package lab;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executors;

public final class Server {
    private record Message(String message) {}

    private Server() {}

    public static void main(String[] args) throws IOException {
        int option = args.length == 0 || args[0].equals("--paper") ? 0 : 1;
        int port = option == 0 ? 3000 : Integer.parseInt(args[0]);
        boolean paper = args.length == option + 1 && args[option].equals("--paper");
        if (!paper && args.length != option) throw new IllegalArgumentException("Usage is Server [port] [--paper]");
        Path site = Path.of("web/dist").toAbsolutePath().normalize();
        var stockReplay = new StockReplayRoutes(paper ? AlpacaHistory.paperFromConsole() : AlpacaHistory.configured(System.getenv()));
        var server = HttpServer.create(new InetSocketAddress(stockReplay.configured() ? "127.0.0.1" : "0.0.0.0", port), 32);
        server.setExecutor(Executors.newFixedThreadPool(Math.clamp(Runtime.getRuntime().availableProcessors(), 2, 8)));
        server.createContext("/", exchange -> handle(exchange, site, stockReplay));
        server.start();
        System.out.printf("Market Making Lab listening on port %d%n", port);
    }

    private static void handle(HttpExchange exchange, Path site, StockReplayRoutes stockReplay) throws IOException {
        try (exchange) {
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                json(exchange, 405, new Message("Use GET for this endpoint"));
                return;
            }

            String path = exchange.getRequestURI().getPath();
            try {
                if (path.startsWith("/api/stock-replay/")) {
                    stockReplay.serve(exchange, query(exchange.getRequestURI().getRawQuery()));
                    return;
                }
                switch (path) {
                    case "/api/health" -> json(exchange, 200, new Message("ok"));
                    case "/api/replay-example" -> json(exchange, 200, ReplayExample.load());
                    case "/api/compare", "/api/batch", "/api/research", "/api/attribution",
                         "/api/event-study", "/api/market", "/api/stress" ->
                            json(exchange, 200, SimulationRequests.evaluate(path.substring(5), query(exchange.getRequestURI().getRawQuery())));
                    default -> {
                        if (path.startsWith("/api/")) {
                            json(exchange, 404, new Message("Unknown endpoint"));
                        } else {
                            asset(exchange, site, path);
                        }
                    }
                }
            } catch (Research.NoEligibleCell ex) {
                json(exchange, 422, new Message(ex.getMessage()));
            } catch (IllegalArgumentException ex) {
                json(exchange, 400, new Message("Invalid simulation settings"));
            }
        }
    }

    private static Map<String, String> query(String raw) {
        var query = new HashMap<String, String>();
        if (raw != null && !raw.isEmpty()) {
            for (String part : raw.split("&")) {
                int equals = part.indexOf('=');
                if (equals > 0) {
                    String key = URLDecoder.decode(part.substring(0, equals), StandardCharsets.UTF_8);
                    String value = URLDecoder.decode(part.substring(equals + 1), StandardCharsets.UTF_8);
                    if (query.putIfAbsent(key, value) != null) {
                        throw new IllegalArgumentException("Duplicate query parameter");
                    }
                }
            }
        }
        return query;
    }

    private static void asset(HttpExchange exchange, Path site, String path) throws IOException {
        Path file = site.resolve(path.equals("/") ? "index.html" : path.substring(1)).normalize();
        if (!file.startsWith(site) || !Files.isRegularFile(file)) {
            json(exchange, 404, new Message("File not found. Build the web app with npm --prefix web run build."));
            return;
        }

        String mime = switch (file.getFileName().toString().replaceFirst("^.*\\.", "")) {
            case "html" -> "text/html; charset=utf-8";
            case "css" -> "text/css; charset=utf-8";
            case "js" -> "text/javascript; charset=utf-8";
            case "woff2" -> "font/woff2";
            default -> "application/octet-stream";
        };
        if (path.equals("/stock-offline.js")) {
            exchange.getResponseHeaders().set("Cache-Control", "no-cache");
        }
        send(exchange, 200, mime, Files.readAllBytes(file));
    }

    private static void json(HttpExchange exchange, int status, Object value) throws IOException {
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        send(exchange, status, "application/json; charset=utf-8", Json.encode(value).getBytes(StandardCharsets.UTF_8));
    }

    private static void send(HttpExchange exchange, int status, String mime, byte[] bytes) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", mime);
        exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }
}

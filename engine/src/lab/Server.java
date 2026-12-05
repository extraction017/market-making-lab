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
        int port = args.length == 0 ? 3000 : Integer.parseInt(args[0]);
        Path site = Path.of("web/dist").toAbsolutePath().normalize();
        var server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 32);
        server.setExecutor(Executors.newFixedThreadPool(Math.clamp(Runtime.getRuntime().availableProcessors(), 2, 8)));
        server.createContext("/", exchange -> handle(exchange, site));
        server.start();
        System.out.printf("Market Making Lab listening on port %d%n", port);
    }

    private static void handle(HttpExchange exchange, Path site) throws IOException {
        try (exchange) {
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                json(exchange, 405, new Message("Use GET for this endpoint"));
                return;
            }

            String path = exchange.getRequestURI().getPath();
            try {
                switch (path) {
                    case "/api/health" -> json(exchange, 200, new Message("ok"));
                    case "/api/compare", "/api/batch" -> compare(exchange, path.endsWith("/batch"));
                    default -> {
                        if (path.startsWith("/api/")) {
                            json(exchange, 404, new Message("Unknown endpoint"));
                        } else {
                            asset(exchange, site, path);
                        }
                    }
                }
            } catch (IllegalArgumentException ex) {
                json(exchange, 400, new Message("Invalid scenario, seed, or quote settings"));
            }
        }
    }

    private static void compare(HttpExchange exchange, boolean batch) throws IOException {
        Map<String, String> query = query(exchange.getRequestURI().getRawQuery());
        var scenario = Tape.Scenario.valueOf(query.getOrDefault("scenario", "ADVERSE"));
        long seed = Long.parseLong(query.getOrDefault("seed", "42"));
        if (seed < 0 || seed > 999_999_999) {
            throw new IllegalArgumentException("Seed is out of range");
        }
        var a = config(query, "a", 2);
        var b = config(query, "b", 5);
        Object result = batch
                ? Simulator.batch(scenario, seed, number(query, "count", 20), a, b)
                : Simulator.compare(scenario, seed, a, b);
        json(exchange, 200, result);
    }

    private static Simulator.Config config(Map<String, String> query, String prefix, int spread) {
        return new Simulator.Config(number(query, prefix + "Spread", spread),
                number(query, prefix + "Latency", 0), number(query, prefix + "Skew", 0),
                number(query, prefix + "Fee", 0));
    }

    private static int number(Map<String, String> query, String key, int fallback) {
        String value = query.get(key);
        return value == null ? fallback : Integer.parseInt(value);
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

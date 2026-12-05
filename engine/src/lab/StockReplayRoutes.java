package lab;

import com.sun.net.httpserver.HttpExchange;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.Semaphore;

final class StockReplayRoutes {
    private record Status(boolean connected, String today, int maxEvents) {}
    private record Error(String message) {}

    private final AlpacaHistory history;
    private final Semaphore downloads = new Semaphore(1);

    StockReplayRoutes(AlpacaHistory history) {
        this.history = history;
    }

    boolean configured() {
        return history != null;
    }

    void serve(HttpExchange exchange, Map<String, String> parameters) throws IOException {
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        switch (exchange.getRequestURI().getPath()) {
            case "/api/stock-replay/status" -> json(exchange, 200,
                    new Status(history != null && isLocal(exchange), LocalDate.now(StockTape.NEW_YORK).toString(), StockTape.MAX_EVENTS));
            case "/api/stock-replay/demo" -> demo(exchange);
            case "/api/stock-replay/history" -> load(exchange, parameters);
            default -> json(exchange, 404, new Error("Unknown stock replay endpoint."));
        }
    }

    private static void demo(HttpExchange exchange) throws IOException {
        try (var tape = StockTape.demo()) {
            binary(exchange, tape);
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            if (exchange.getResponseCode() == -1) json(exchange, 503, new Error("Demo generation was interrupted. Try again."));
        }
    }

    private void load(HttpExchange exchange, Map<String, String> parameters) throws IOException {
        if (history == null || !isLocal(exchange)) {
            json(exchange, 503, new Error("Start the local server with Alpaca credentials to load stock history."));
            return;
        }
        if (!"1".equals(exchange.getRequestHeaders().getFirst("X-MML-Replay"))) {
            json(exchange, 403, new Error("Load market data from the local Stock Replay page."));
            return;
        }
        AlpacaHistory.Query query;
        try {
            query = AlpacaHistory.Query.from(parameters, history.today());
        } catch (IllegalArgumentException invalid) {
            json(exchange, 400, new Error(invalid.getMessage()));
            return;
        }
        if (!downloads.tryAcquire()) {
            json(exchange, 429, new Error("Another market tape is downloading. Try again in a moment."));
            return;
        }
        try (var tape = history.load(query)) {
            if (tape.header().events() == 0) {
                json(exchange, 404, new Error("The feed returned no regular-session events. Check the ticker, date range and feed."));
            } else {
                binary(exchange, tape);
            }
        } catch (AlpacaHistory.ProviderError failure) {
            switch (failure.status) {
                case 401, 403 -> json(exchange, 403,
                        new Error("Alpaca denied this request. Check the credentials, calendar environment and feed entitlement."));
                case 429 -> json(exchange, 429,
                        new Error("Alpaca rate-limited the download. Wait a minute or try fewer sessions."));
                default -> json(exchange, 502, new Error("Alpaca could not complete the request. Try a shorter range or retry later."));
            }
        } catch (StockTape.Limit limit) {
            json(exchange, 413, new Error(limit.getMessage()));
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            if (exchange.getResponseCode() == -1) json(exchange, 503, new Error("The download was interrupted. Try again."));
        } catch (IOException | IllegalArgumentException | DateTimeException failure) {
            if (exchange.getResponseCode() == -1) {
                json(exchange, 502, new Error("The feed did not return a complete, valid tape. Try again or choose a shorter range."));
            }
        } finally {
            downloads.release();
        }
    }

    private static boolean isLocal(HttpExchange exchange) {
        if (exchange.getRemoteAddress().getAddress() == null || !exchange.getRemoteAddress().getAddress().isLoopbackAddress()) {
            return false;
        }
        String header = exchange.getRequestHeaders().getFirst("Host");
        if (header == null) return false;
        try {
            String host = URI.create("http://" + header).getHost();
            return "localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host) || "[::1]".equals(host);
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    private static void binary(HttpExchange exchange, StockTape.Output tape) throws IOException {
        byte[] manifest = tape.manifest();
        exchange.getResponseHeaders().set("Content-Type", "application/octet-stream");
        exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        exchange.sendResponseHeaders(200, tape.length(manifest));
        tape.writeTo(exchange.getResponseBody(), manifest);
    }

    private static void json(HttpExchange exchange, int status, Record value) throws IOException {
        byte[] contents = Json.encode(value).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        exchange.sendResponseHeaders(status, contents.length);
        exchange.getResponseBody().write(contents);
    }
}

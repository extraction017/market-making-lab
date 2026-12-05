package lab;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.DateTimeException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

final class AlpacaHistory {
    private static final String DATA_HOST = "https://data.alpaca.markets";
    private static final String PAPER_HOST = "https://paper-api.alpaca.markets";
    private static final String LIVE_HOST = "https://api.alpaca.markets";
    private static final int PAGE_SIZE = 10_000;

    enum Feed {
        IEX("iex", 0), SIP_DELAYED("sip", 15), SIP_REALTIME("sip", 0);

        final String parameter;
        final int delayMinutes;

        Feed(String parameter, int delayMinutes) {
            this.parameter = parameter;
            this.delayMinutes = delayMinutes;
        }

        Instant cutoff(Instant now) {
            // A one-second margin absorbs boundary rounding on delayed SIP requests.
            return delayMinutes == 0 ? now : now.minusSeconds(delayMinutes * 60L + 1);
        }
    }

    record Query(String symbol, LocalDate start, LocalDate end, Feed feed) {
        static Query from(Map<String, String> parameters, LocalDate today) {
            try {
                String symbol = parameters.getOrDefault("symbol", "AAPL").strip().toUpperCase(Locale.ROOT);
                LocalDate end = LocalDate.parse(parameters.getOrDefault("end", today.toString()));
                LocalDate start = LocalDate.parse(parameters.getOrDefault("start", end.minusDays(6).toString()));
                if (!symbol.matches("[A-Z][A-Z0-9.-]{0,9}") || end.isAfter(today) || start.isAfter(end)
                        || start.isBefore(end.minusDays(6))) throw new IllegalArgumentException();
                return new Query(symbol, start, end, Feed.valueOf(parameters.getOrDefault("feed", "IEX")));
            } catch (IllegalArgumentException | DateTimeException invalid) {
                throw new IllegalArgumentException("Choose one US ticker and up to seven calendar days ending no later than today.");
            }
        }
    }

    @FunctionalInterface
    interface Requester {
        Object get(String host, String route, Map<String, String> query) throws IOException, InterruptedException;
    }

    static final class ProviderError extends IOException {
        final int status;

        ProviderError(int status) {
            this.status = status;
        }
    }

    private final Requester request;
    private final Clock clock;
    private final String calendarHost;

    AlpacaHistory(Requester request, Clock clock, boolean paperCalendar) {
        this.request = request;
        this.clock = clock;
        this.calendarHost = paperCalendar ? PAPER_HOST : LIVE_HOST;
    }

    static AlpacaHistory configured(Map<String, String> environment) {
        String key = environment.getOrDefault("APCA_API_KEY_ID", "");
        String secret = environment.getOrDefault("APCA_API_SECRET_KEY", "");
        return configured(key, secret, !"live".equals(environment.get("MML_ALPACA_CALENDAR")));
    }

    static AlpacaHistory paperFromConsole() {
        var console = System.console();
        if (console == null) throw new IllegalStateException("Start paper mode from an interactive terminal.");
        char[] key = console.readPassword("Alpaca paper key ID > ");
        char[] secret = null;
        try {
            if (key == null) throw new IllegalArgumentException("Both Alpaca paper credentials are required.");
            secret = console.readPassword("Alpaca paper secret > ");
            AlpacaHistory history = secret == null ? null : configured(new String(key), new String(secret), true);
            if (history == null) throw new IllegalArgumentException("Both Alpaca paper credentials are required.");
            return history;
        } finally {
            if (key != null) Arrays.fill(key, '\0');
            if (secret != null) Arrays.fill(secret, '\0');
        }
    }

    private static AlpacaHistory configured(String key, String secret, boolean paperCalendar) {
        if (key.isBlank() || secret.isBlank()) return null;
        var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        return new AlpacaHistory((host, route, query) -> {
            var uri = new StringBuilder(host).append(route).append('?');
            for (var entry : query.entrySet()) {
                uri.append(URLEncoder.encode(entry.getKey(), StandardCharsets.UTF_8)).append('=')
                        .append(URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8)).append('&');
            }
            uri.setLength(uri.length() - 1);
            var call = HttpRequest.newBuilder(URI.create(uri.toString())).timeout(Duration.ofSeconds(25))
                    .header("Accept", "application/json").header("APCA-API-KEY-ID", key)
                    .header("APCA-API-SECRET-KEY", secret).GET().build();
            var response = client.send(call, HttpResponse.BodyHandlers.ofInputStream());
            try (var body = response.body()) {
                if (response.statusCode() != 200) throw new ProviderError(response.statusCode());
                byte[] bytes = body.readNBytes(8_000_001);
                if (bytes.length > 8_000_000) throw new IOException("The feed response exceeded the page size limit.");
                return JsonInput.parse(new String(bytes, StandardCharsets.UTF_8));
            }
        }, Clock.systemUTC(), paperCalendar);
    }

    LocalDate today() {
        return LocalDate.now(clock.withZone(StockTape.NEW_YORK));
    }

    StockTape.Output load(Query query) throws IOException, InterruptedException {
        Instant through = query.feed().cutoff(clock.instant());
        List<StockTape.Session> sessions = sessions(query, through);
        return StockTape.capture("ALPACA", query.symbol(), query.feed().name(), query.start(), query.end(), through,
                "round lots", sessions, sink -> {
                    for (StockTape.Session session : sessions) merge(query, session, through, sink);
                });
    }

    private List<StockTape.Session> sessions(Query query, Instant through) throws IOException, InterruptedException {
        var calendar = JsonInput.array(request.get(calendarHost, "/v2/calendar",
                Map.of("start", query.start().toString(), "end", query.end().toString())));
        var sessions = new ArrayList<StockTape.Session>();
        var dates = new HashSet<LocalDate>();
        for (Object day : calendar) {
            var row = JsonInput.object(day);
            LocalDate date = LocalDate.parse(JsonInput.string(row.get("date")));
            LocalTime open = LocalTime.parse(JsonInput.string(row.get("open")));
            LocalTime close = LocalTime.parse(JsonInput.string(row.get("close")));
            if (date.isBefore(query.start()) || date.isAfter(query.end()) || !dates.add(date) || !open.isBefore(close)) {
                throw new IOException("The provider returned an invalid trading calendar.");
            }
            StockTape.Session session = StockTape.session(date, open, close);
            if (session.open() <= StockTape.micros(through)) sessions.add(session);
        }
        sessions.sort(Comparator.comparingLong(StockTape.Session::open));
        return List.copyOf(sessions);
    }

    private void merge(Query query, StockTape.Session session, Instant through, StockTape.Sink sink)
            throws IOException, InterruptedException {
        Instant open = StockTape.instant(session.open());
        Instant close = StockTape.instant(session.close()).minusNanos(1);
        Instant end = through.isBefore(close) ? through : close;
        var quotes = new Cursor(query, "quotes", open, end);
        var trades = new Cursor(query, "trades", open, end);
        StockTape.Event quote = quotes.next();
        StockTape.Event trade = trades.next();
        while (quote != null || trade != null) {
            if (quote != null && (trade == null || !quote.stamp().isAfter(trade.stamp()))) {
                sink.add(quote);
                quote = quotes.next();
            } else {
                sink.add(trade);
                trade = trades.next();
            }
        }
    }

    private final class Cursor {
        private final Query settings;
        private final String stream;
        private final Instant start;
        private final Instant end;
        private final Set<String> seen = new HashSet<>();
        private List<?> page = List.of();
        private int index;
        private String token;
        private boolean loaded;
        private Instant previous;

        Cursor(Query settings, String stream, Instant start, Instant end) {
            this.settings = settings;
            this.stream = stream;
            this.start = start;
            this.end = end;
        }

        StockTape.Event next() throws IOException, InterruptedException {
            while (true) {
                if (index >= page.size()) {
                    if (loaded && token == null) return null;
                    fetch();
                    continue;
                }
                var row = JsonInput.object(page.get(index++));
                Instant stamp = Instant.parse(JsonInput.string(row.get("t")));
                if (previous != null && stamp.isBefore(previous)) throw new IOException("The feed returned events out of order.");
                previous = stamp;
                if (stamp.isBefore(start) || stamp.isAfter(end)) {
                    throw new IOException("The feed returned an event outside the requested session.");
                }
                return switch (stream) {
                    case "quotes" -> StockTape.Event.quote(stamp, price(row, "bp"), size(row, "bs"),
                            price(row, "ap"), size(row, "as"));
                    default -> StockTape.Event.trade(stamp, price(row, "p"), size(row, "s"), regular(row.get("c")));
                };
            }
        }

        private void fetch() throws IOException, InterruptedException {
            var parameters = new LinkedHashMap<String, String>();
            parameters.put("symbols", settings.symbol());
            parameters.put("start", start.toString());
            parameters.put("end", end.toString());
            parameters.put("feed", settings.feed().parameter);
            parameters.put("limit", String.valueOf(PAGE_SIZE));
            parameters.put("sort", "asc");
            if (token != null) parameters.put("page_token", token);
            var response = JsonInput.object(request.get(DATA_HOST, "/v2/stocks/" + stream, parameters));
            if (!response.containsKey(stream)) throw new IOException("The feed response did not contain " + stream + ".");
            Object grouped = response.get(stream);
            Object rows = grouped == null ? null : JsonInput.object(grouped).get(settings.symbol());
            page = rows == null ? List.of() : JsonInput.array(rows);
            token = response.get("next_page_token") == null ? null : JsonInput.string(response.get("next_page_token"));
            if (token != null && (token.isBlank() || token.length() > 3500 || !seen.add(token) || seen.size() > 1000)) {
                throw new IOException("The provider returned an invalid continuation token.");
            }
            index = 0;
            loaded = true;
        }
    }

    private static double price(Map<?, ?> event, String key) {
        double value = JsonInput.number(event.get(key));
        if (value < 0 || value > 1_000_000_000) throw new IllegalArgumentException("Invalid price in feed");
        return value;
    }

    private static int size(Map<?, ?> event, String key) {
        double value = JsonInput.number(event.get(key));
        if (value < 0 || value > Integer.MAX_VALUE || value != (int) value) throw new IllegalArgumentException("Invalid size in feed");
        return (int) value;
    }

    private static boolean regular(Object raw) {
        if (!(raw instanceof List<?> codes)) return false;
        return codes.contains("@") && codes.stream().allMatch(code -> "@".equals(code) || "I".equals(code));
    }
}

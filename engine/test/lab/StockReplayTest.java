package lab;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

final class StockReplayTest {
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-27T18:05:00Z"), ZoneOffset.UTC);
    private static final LocalDate DATE = LocalDate.of(2026, 11, 27);
    private static final Map<String, String> DAY = Map.of("date", "2026-11-27", "open", "09:30", "close", "13:00");
    private static final String OPEN = "2026-11-27T14:30:00Z";
    private static final String TIE = "2026-11-27T14:30:00.100000012Z";
    private static final String AFTER = "2026-11-27T14:30:00.100000017Z";

    static void run() throws IOException, InterruptedException {
        queryValidation();
        historyPreservesProviderOrderAndSessionLimits();
        invalidContinuationFails();
        demoIsDeterministic();
    }

    private static void queryValidation() {
        var defaults = AlpacaHistory.Query.from(Map.of("symbol", " aapl "), DATE);
        equal("AAPL", defaults.symbol());
        equal(DATE.minusDays(6), defaults.start());
        equal(DATE, defaults.end());
        equal(AlpacaHistory.Feed.IEX, defaults.feed());
        rejects(Map.of("symbol", "AAPL,MSFT"));
        rejects(Map.of("end", DATE.plusDays(1).toString()));
        rejects(Map.of("start", DATE.minusDays(7).toString()));
        rejects(Map.of("start", "2026-02-31"));
    }

    private static void historyPreservesProviderOrderAndSessionLimits() throws IOException, InterruptedException {
        var paths = new ArrayList<String>();
        var history = new AlpacaHistory((host, route, request) -> {
            paths.add(route);
            if (route.equals("/v2/calendar")) {
                equal("https://paper-api.alpaca.markets", host);
                equal(DATE.toString(), request.get("start"));
                return List.of(DAY);
            }
            equal("https://data.alpaca.markets", host);
            equal(OPEN, request.get("start"));
            equal("2026-11-27T17:49:59Z", request.get("end"));
            equal("sip", request.get("feed"));
            equal("asc", request.get("sort"));
            return switch (route) {
                case "/v2/stocks/quotes" -> request.containsKey("page_token")
                        ? page("quotes", null, quote(AFTER, 100.04))
                        : page("quotes", "p2", quote(OPEN, 100.00), quote(TIE, 100.02));
                case "/v2/stocks/trades" -> page("trades", null, trade(TIE, List.of("@", "I")), trade(AFTER, List.of("@", "Z")));
                default -> throw new AssertionError(route);
            };
        }, CLOCK, true);
        var query = AlpacaHistory.Query.from(Map.of("start", DATE.toString(), "feed", "SIP_DELAYED"), DATE);
        try (var tape = history.load(query)) {
            equal(5, tape.header().events());
            equal("round lots", tape.header().quoteSizeUnit());
            equal(StockTape.micros(Instant.parse("2026-11-27T18:00:00Z")), tape.header().sessions().getFirst().close());
            equal(StockTape.micros(Instant.parse("2026-11-27T17:49:59Z")), tape.header().requestedThrough());
            byte[] binary = encode(tape);
            var input = new DataInputStream(new ByteArrayInputStream(binary));
            equal(StockTape.MAGIC, input.readInt());
            equal(tape.manifest().length, input.skipBytes(input.readInt()));
            var kinds = new ArrayList<Integer>();
            var stamps = new ArrayList<Double>();
            while (input.available() != 0) {
                stamps.add(input.readDouble());
                kinds.add(input.readUnsignedByte());
                input.skipNBytes(24);
            }
            equal(List.of(1, 1, 2, 1, 3), kinds);
            equal(stamps.get(1), stamps.get(4));
        }
        equal(List.of("/v2/calendar", "/v2/stocks/quotes", "/v2/stocks/trades", "/v2/stocks/quotes"), paths);
    }

    private static void invalidContinuationFails() throws InterruptedException {
        var history = new AlpacaHistory((host, route, request) -> switch (route) {
            case "/v2/calendar" -> List.of(DAY);
            case "/v2/stocks/quotes" -> page("quotes", "same");
            case "/v2/stocks/trades" -> page("trades", null);
            default -> throw new AssertionError(route);
        }, CLOCK, false);
        var query = AlpacaHistory.Query.from(Map.of("start", DATE.toString()), DATE);
        try (var ignored = history.load(query)) {
            throw new AssertionError("Accepted a repeated token");
        } catch (IOException expected) {
            equal("The provider returned an invalid continuation token.", expected.getMessage());
        }
    }

    private static void demoIsDeterministic() throws IOException, InterruptedException {
        try (var a = StockTape.demo(); var b = StockTape.demo()) {
            equal(5, a.header().sessions().size());
            equal("shares", a.header().quoteSizeUnit());
            equal(true, Arrays.equals(encode(a), encode(b)));
        }
    }

    private static byte[] encode(StockTape.Output tape) throws IOException {
        var bytes = new ByteArrayOutputStream();
        tape.writeTo(bytes, tape.manifest());
        equal(tape.length(tape.manifest()), (long) bytes.size());
        return bytes.toByteArray();
    }

    private static Map<String, Object> page(String group, String token, Object... rows) {
        var response = new HashMap<String, Object>();
        response.put(group, Map.of("AAPL", List.of(rows)));
        response.put("next_page_token", token);
        return response;
    }

    private static Map<String, Object> quote(String stamp, double bid) {
        return Map.of("t", stamp, "bp", bid, "bs", 2, "ap", bid + .02, "as", 3);
    }

    private static Map<String, Object> trade(String stamp, List<String> conditions) {
        return Map.of("t", stamp, "p", 100.02, "s", 40, "c", conditions);
    }

    private static void rejects(Map<String, String> input) {
        try {
            AlpacaHistory.Query.from(input, DATE);
            throw new AssertionError("Accepted invalid query: " + input);
        } catch (IllegalArgumentException expected) { }
    }

    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError("Expected " + expected + ", got " + actual);
    }
}

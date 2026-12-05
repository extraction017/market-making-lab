package lab;

import java.io.BufferedOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.SplittableRandom;

final class StockTape {
    static final ZoneId NEW_YORK = ZoneId.of("America/New_York");
    static final int MAGIC = 0x4d4d5231; // MMR1
    static final int EVENT_BYTES = 33;
    static final int MAX_EVENTS = 2_000_000;
    static final byte QUOTE = 1;
    static final byte REGULAR_TRADE = 2;
    static final byte OTHER_TRADE = 3;

    record Session(String date, long open, long close) {}

    record Header(String source, String symbol, String feed, String startDate, String endDate,
                  long requestedThrough, String quoteSizeUnit, int events, List<Session> sessions) {}

    record Event(Instant stamp, byte kind, double price, int size, double ask, int askSize) {
        static Event quote(Instant stamp, double bid, int bidSize, double ask, int askSize) {
            return new Event(stamp, QUOTE, bid, bidSize, ask, askSize);
        }

        static Event trade(Instant stamp, double price, int shares, boolean regular) {
            return new Event(stamp, regular ? REGULAR_TRADE : OTHER_TRADE, price, shares, 0, 0);
        }
    }

    record Output(Header header, Path file) implements AutoCloseable {
        byte[] manifest() {
            return Json.encode(header).getBytes(StandardCharsets.UTF_8);
        }

        long length(byte[] manifest) {
            return 8L + manifest.length + (long) header.events() * EVENT_BYTES;
        }

        void writeTo(OutputStream destination, byte[] manifest) throws IOException {
            var output = new DataOutputStream(destination);
            output.writeInt(MAGIC);
            output.writeInt(manifest.length);
            output.write(manifest);
            Files.copy(file, output);
        }

        @Override public void close() throws IOException {
            Files.deleteIfExists(file);
        }
    }

    static final class Limit extends IOException {
        Limit() { super("This range exceeds the two-million-event limit. Shorten it or use the IEX feed."); }
    }

    @FunctionalInterface
    interface Producer {
        void write(Sink sink) throws IOException, InterruptedException;
    }

    static final class Sink {
        private final DataOutputStream output;
        private int count;
        private Instant previous;

        Sink(DataOutputStream output) {
            this.output = output;
        }

        void add(Event event) throws IOException {
            if (count == MAX_EVENTS) throw new Limit();
            if (previous != null && event.stamp().isBefore(previous)) throw new IOException("The feed returned events out of order.");
            previous = event.stamp();
            output.writeDouble(micros(event.stamp()));
            output.writeByte(event.kind());
            output.writeDouble(event.price());
            output.writeInt(event.size());
            output.writeDouble(event.ask());
            output.writeInt(event.askSize());
            count++;
        }
    }

    private StockTape() {}

    static Session session(LocalDate date, LocalTime open, LocalTime close) {
        return new Session(date.toString(), micros(ZonedDateTime.of(date, open, NEW_YORK).toInstant()),
                micros(ZonedDateTime.of(date, close, NEW_YORK).toInstant()));
    }

    static long micros(Instant time) {
        return time.getEpochSecond() * 1_000_000 + time.getNano() / 1000;
    }

    static Instant instant(long micros) {
        return Instant.ofEpochSecond(Math.floorDiv(micros, 1_000_000), Math.floorMod(micros, 1_000_000) * 1000);
    }

    static Output capture(String source, String symbol, String feed, LocalDate start, LocalDate end,
                          Instant through, String quoteSizeUnit, List<Session> sessions, Producer producer)
            throws IOException, InterruptedException {
        Path file = Files.createTempFile("market-making-stock-tape-", ".events");
        boolean complete = false;
        try {
            int count;
            try (var stream = new DataOutputStream(new BufferedOutputStream(Files.newOutputStream(file)))) {
                var sink = new Sink(stream);
                producer.write(sink);
                count = sink.count;
            }
            var header = new Header(source, symbol, feed, start.toString(), end.toString(), micros(through),
                    quoteSizeUnit, count, List.copyOf(sessions));
            complete = true;
            return new Output(header, file);
        } finally {
            if (!complete) Files.deleteIfExists(file);
        }
    }

    static Output demo() throws IOException, InterruptedException {
        LocalDate first = LocalDate.of(2026, 11, 30);
        var sessions = new ArrayList<Session>();
        for (int day = 0; day < 5; day++) {
            sessions.add(session(first.plusDays(day), LocalTime.of(9, 30), LocalTime.of(16, 0)));
        }
        return capture("DEMO", "DEMO", "synthetic", first, first.plusDays(4), instant(sessions.getLast().close()),
                "shares", sessions, sink -> {
                    var random = new SplittableRandom(42);
                    int mid = 18_650;
                    for (Session session : sessions) {
                        Instant open = instant(session.open());
                        Instant close = instant(session.close());
                        for (Instant time = open; time.isBefore(close); time = time.plusSeconds(5)) {
                            mid += random.nextInt(-3, 4);
                            sink.add(Event.quote(time, (mid - 1) / 100.0, random.nextInt(50, 500),
                                    (mid + 1) / 100.0, random.nextInt(50, 500)));
                            if (time.getEpochSecond() % 15 == 0) {
                                sink.add(Event.trade(time.plusMillis(100), (mid + random.nextInt(-3, 4)) / 100.0,
                                        random.nextInt(10, 180), true));
                            }
                            // Dense two-sided order flow makes slow speed useful around the open.
                            if (time.isBefore(open.plusSeconds(15))) {
                                for (int i = 1; i < 10; i++) {
                                    sink.add(Event.trade(time.plusMillis(100 + i * 125L), (mid + random.nextInt(-5, 6)) / 100.0,
                                            random.nextInt(5, 80), true));
                                }
                            }
                        }
                    }
                });
    }
}

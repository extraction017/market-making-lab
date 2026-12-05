package lab;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static lab.Book.Side;
import static lab.Tape.Frame;
import static lab.Tape.Scenario;

final class Simulator {
    static final int MARKOUT_TICKS = 8;

    record Config(int halfSpread, int latencyMs, int skew, int feeBps) {
        Config {
            if (halfSpread < 1 || halfSpread > 12 || latencyMs < 0 || latencyMs > 2000 ||
                    skew < 0 || skew > 5 || feeBps < 0 || feeBps > 5) {
                throw new IllegalArgumentException("Quote settings are outside the allowed range");
            }
        }
    }

    record Fill(int tick, Side side, int price, int size, int reference,
                Integer futureReference, Integer markout, boolean informed, long orderId,
                int queueAheadBefore) {}

    record Point(int tick, int reference, double pnl, int inventory, Integer quoteBid,
                 Integer quoteAsk, int bidAhead, int askAhead, Side aggressor, int flowSize,
                 boolean informed, List<Book.Level> bids, List<Book.Level> asks) {}

    record Metrics(int fills, int volume, double pnl, Double markout, int markedVolume,
                   int peakInventory, int finalInventory, double fees, long executionEdge,
                   long inventoryRevaluation) {}

    record Run(Config config, List<Point> points, List<Fill> fills, Metrics metrics) {}
    record Comparison(Scenario scenario, long seed, int tickMs, int markoutMs, Run baseline, Run variant) {}
    record SeedResult(long seed, double baselinePnl, double variantPnl, double delta) {}
    record Batch(List<SeedResult> seeds, double meanDelta, double medianDelta, int variantWins) {}

    private record Quote(int dueTick, int bid, int ask, int size) {}

    private static final class WorkingQuote {
        final Side side;
        long id;
        int price;

        WorkingQuote(Side side) {
            this.side = side;
        }

        void update(Book book, int target, int size) {
            if (book.contains(id) && price == target) {
                return;
            }
            book.cancel(id);
            id = book.post(side, target, size, true);
            price = target;
        }

        Integer activePrice(Book book) {
            return book.contains(id) ? price : null;
        }
    }

    private Simulator() {}

    static Comparison compare(Scenario scenario, long seed, Config baseline, Config variant) {
        var tape = Tape.generate(scenario, seed);
        return new Comparison(scenario, seed, Tape.TICK_MS, Tape.TICK_MS * MARKOUT_TICKS,
                run(tape, baseline, scenario, true), run(tape, variant, scenario, true));
    }

    static Batch batch(Scenario scenario, long firstSeed, int count, Config baseline, Config variant) {
        if (count < 1 || count > 40) {
            throw new IllegalArgumentException("Batch size must be between 1 and 40");
        }
        var results = new ArrayList<SeedResult>(count);
        for (int i = 0; i < count; i++) {
            long seed = firstSeed + i;
            var tape = Tape.generate(scenario, seed);
            double a = run(tape, baseline, scenario, false).metrics().pnl();
            double b = run(tape, variant, scenario, false).metrics().pnl();
            results.add(new SeedResult(seed, a, b, b - a));
        }
        double[] deltas = results.stream().mapToDouble(SeedResult::delta).sorted().toArray();
        return new Batch(List.copyOf(results), Arrays.stream(deltas).average().orElseThrow(),
                (deltas[(count - 1) / 2] + deltas[count / 2]) / 2,
                (int) Arrays.stream(deltas).filter(delta -> delta > 0).count());
    }

    private static Run run(List<Frame> tape, Config config, Scenario scenario, boolean capture) {
        Book book = new Book();
        WorkingQuote bid = new WorkingQuote(Side.BUY);
        WorkingQuote ask = new WorkingQuote(Side.SELL);
        var pending = new ArrayDeque<Quote>();
        var background = new ArrayList<Long>();
        var points = new ArrayList<Point>();
        var fills = new ArrayList<Fill>();
        int inventory = 0;
        int peak = 0;
        int volume = 0;
        int fillCount = 0;
        int markedVolume = 0;
        long totalMarkout = 0;
        long cash = 0; // Cash and fees are fixed-point, at 1/10,000 of one tick.
        long fees = 0;
        long executionEdge = 0;
        long inventoryRevaluation = 0;
        int previous = 0;
        int delay = (config.latencyMs() + Tape.TICK_MS - 1) / Tape.TICK_MS;

        for (Frame frame : tape) {
            int mid = frame.reference();
            int tick = frame.tick();
            if (tick > 0) {
                inventoryRevaluation += (long) inventory * (mid - previous);
            }
            if (mid != previous || (scenario != Scenario.QUEUE && tick % 5 == 0)) {
                for (long id : background) {
                    book.cancel(id);
                }
                background.clear();
                int inside = scenario == Scenario.QUEUE ? 2 : 5;
                for (Side side : Side.values()) {
                    for (int offset : new int[]{inside, 8, 11}) {
                        long id = book.post(side, mid - side.sign * offset, frame.depth(), false);
                        if (id != 0) {
                            background.add(id);
                        }
                    }
                }
            }
            previous = mid;

            // Decisions observe the current reference and previous inventory before incoming flow.
            int tilt = Math.clamp(inventory * config.skew() / 4, -10, 10);
            int bidDistance = Math.max(1, config.halfSpread() + tilt);
            int askDistance = Math.max(1, config.halfSpread() - tilt);
            pending.add(new Quote(tick + delay, mid - bidDistance, mid + askDistance, 4));
            while (!pending.isEmpty() && pending.peek().dueTick() <= tick) {
                Quote quote = pending.remove();
                bid.update(book, quote.bid(), quote.size());
                ask.update(book, quote.ask(), quote.size());
            }

            int bidAheadBefore = capture ? book.ahead(bid.id) : 0;
            int askAheadBefore = capture ? book.ahead(ask.id) : 0;
            int limit = mid + frame.aggressor().sign * frame.reach();
            for (Book.Trade trade : book.take(frame.aggressor(), limit, frame.size())) {
                if (!trade.strategy()) {
                    continue;
                }
                int signedSize = trade.makerSide().sign * trade.size();
                long fee = (long) trade.price() * trade.size() * config.feeBps();
                inventory += signedSize;
                peak = Math.max(peak, Math.abs(inventory));
                cash -= (long) signedSize * trade.price() * 10_000 + fee;
                fees += fee;
                executionEdge += (long) signedSize * (mid - trade.price());
                volume += trade.size();
                fillCount++;

                int futureTick = tick + MARKOUT_TICKS;
                Integer future = futureTick < tape.size() ? tape.get(futureTick).reference() : null;
                Integer markout = future == null ? null : trade.makerSide().sign * (future - trade.price());
                if (markout != null) {
                    totalMarkout += (long) markout * trade.size();
                    markedVolume += trade.size();
                }
                if (capture) {
                    fills.add(new Fill(tick, trade.makerSide(), trade.price(), trade.size(), mid, future,
                            markout, frame.informed(), trade.restingId(),
                            trade.makerSide() == Side.BUY ? bidAheadBefore : askAheadBefore));
                }
            }

            if (capture) {
                points.add(new Point(tick, mid, equity(cash, inventory, mid), inventory,
                        bid.activePrice(book), ask.activePrice(book), book.ahead(bid.id), book.ahead(ask.id),
                        frame.aggressor(), frame.size(), frame.informed(),
                        book.depth(Side.BUY, 5), book.depth(Side.SELL, 5)));
            }
        }

        double pnl = equity(cash, inventory, tape.getLast().reference());
        Double meanMarkout = markedVolume == 0 ? null : (double) totalMarkout / markedVolume;
        return new Run(config, List.copyOf(points), List.copyOf(fills),
                new Metrics(fillCount, volume, pnl, meanMarkout, markedVolume, peak, inventory, fees / 10_000.0,
                        executionEdge, inventoryRevaluation));
    }

    private static double equity(long cash, int inventory, int reference) {
        return (cash + (long) inventory * reference * 10_000) / 10_000.0;
    }
}

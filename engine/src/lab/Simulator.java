package lab;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;

import static lab.Book.Side;
import static lab.Tape.Frame;
import static lab.Tape.Scenario;

final class Simulator {
    static final int MARKOUT_TICKS = 8;

    record Config(int halfSpread, int latencyMs, int skew, int feeBps, QuotePolicy policy) {
        Config(int halfSpread, int latencyMs, int skew, int feeBps) {
            this(halfSpread, latencyMs, skew, feeBps, QuotePolicy.DEFAULT);
        }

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

    record Sweep(Integer bidBefore, Integer askBefore, int limit, int queueAheadBefore,
                 int executedAtBetterPrices, int makerFilled, boolean quoteRejected) {}

    enum QuoteAction { POSTED, KEPT, REPRICED, REFRESHED, RESIZED, RISK_LIMITED, REJECTED }
    record Decision(int tick, int dueTick, int inventory, Integer bid, Integer ask, int size,
                    QuoteSignal.Reading signal, @Json.OmitIfNull InventoryControl.Reading control) {}
    record QuoteState(long id, int price, int remaining, int postedTick) {}
    record QuoteUpdate(QuoteAction action, int capacity, QuoteState previous, QuoteState live) {}
    record Arrival(Decision decision, QuoteUpdate bid, QuoteUpdate ask) {}
    record Accounting(long cashFixed, long execution, long revaluation, double fees) {}
    record StudyPoint(double pnl, int inventory, int makerSize) {}
    record Trace(Decision decision, Arrival arrival, QuoteState bidAfter, QuoteState askAfter,
                 List<Book.Trade> trades, int unmatched, Accounting accounting) {}

    record Point(int tick, int reference, double pnl, int inventory, Integer quoteBid,
                 Integer quoteAsk, int bidAhead, int askAhead, Side aggressor, int flowSize,
                 boolean informed, int regime, boolean backgroundRefreshed,
                 List<Book.Level> bids, List<Book.Level> asks, Sweep sweep, Trace trace) {}

    record Metrics(int fills, int volume, double pnl, Double markout, int markedVolume,
                   int peakInventory, int finalInventory, double fees, long executionEdge,
                   long inventoryRevaluation, double maxDrawdown) {}

    record Run(Config config, List<Point> points, List<Fill> fills, Metrics metrics,
               Diagnostics.Report diagnostics, TerminalBook terminal, TerminalBook.Closeout closeout) {}
    record Comparison(Scenario scenario, long seed, int tickMs, int markoutMs, MarketProgram market,
                      Run baseline, Run variant, ReplayManifest manifest, PairAudit.Audit audit) {}
    record SeedResult(long seed, double baselinePnl, double variantPnl, double delta) {}
    record Batch(List<SeedResult> seeds, double meanDelta, double medianDelta, int variantWins) {}

    private static final class WorkingQuote {
        final Side side;
        long id;
        int price;
        int postedTick;
        boolean rejected;

        WorkingQuote(Side side) {
            this.side = side;
        }

        QuoteUpdate update(Book book, Integer target, int inventory, int tick, QuotePolicy policy, boolean capture) {
            int capacity = target == null ? 0 : policy.capacity(side, inventory);
            QuoteState previous = capture ? state(book) : null;
            QuoteAction action;
            int remaining = book.remaining(id);
            if (capacity == 0) {
                book.cancel(id);
                id = 0;
                rejected = false;
                action = QuoteAction.RISK_LIMITED;
            } else if (remaining > 0 && remaining <= capacity && !policy.expired(postedTick, tick)
                    && Math.abs(price - target) < policy.repriceTicks()) {
                action = QuoteAction.KEPT;
            } else {
                action = remaining == 0 ? QuoteAction.POSTED : remaining > capacity ? QuoteAction.RESIZED
                        : Math.abs(price - target) >= policy.repriceTicks() ? QuoteAction.REPRICED : QuoteAction.REFRESHED;
                book.cancel(id);
                id = book.post(side, target, capacity, true);
                price = target;
                postedTick = tick;
                rejected = id == 0;
                if (rejected) action = QuoteAction.REJECTED;
            }
            return capture ? new QuoteUpdate(action, capacity, previous, state(book)) : null;
        }

        Integer activePrice(Book book) {
            return book.contains(id) ? price : null;
        }

        QuoteState state(Book book) {
            int remaining = book.remaining(id);
            return remaining == 0 ? null : new QuoteState(id, price, remaining, postedTick);
        }
    }

    private Simulator() {}

    static Comparison compare(Scenario scenario, long seed, Config baseline, Config variant) {
        return compare(scenario, seed, baseline, variant, null);
    }

    static Comparison compare(Scenario scenario, long seed, Config baseline, Config variant, MarketProgram market) {
        var tape = Tape.generate(scenario, seed, market);
        var a = run(tape, baseline, true);
        var b = baseline.equals(variant) ? a : run(tape, variant, true);
        return new Comparison(scenario, seed, Tape.TICK_MS, Tape.TICK_MS * MARKOUT_TICKS, market,
                a, b, ReplayManifest.build(tape, a, b), PairAudit.compare(a, b));
    }

    static Batch batch(Scenario scenario, long firstSeed, int count, Config baseline, Config variant) {
        return batch(scenario, firstSeed, count, baseline, variant, null);
    }

    static Batch batch(Scenario scenario, long firstSeed, int count, Config baseline, Config variant, MarketProgram market) {
        if (count < 1 || count > 40) {
            throw new IllegalArgumentException("Batch size must be between 1 and 40");
        }
        var results = new ArrayList<SeedResult>(count);
        for (int i = 0; i < count; i++) {
            long seed = firstSeed + i;
            var tape = Tape.generate(scenario, seed, market);
            double a = summarize(tape, baseline).pnl();
            double b = summarize(tape, variant).pnl();
            results.add(new SeedResult(seed, a, b, b - a));
        }
        double[] deltas = results.stream().mapToDouble(SeedResult::delta).sorted().toArray();
        return new Batch(List.copyOf(results), Arrays.stream(deltas).average().orElseThrow(),
                (deltas[(count - 1) / 2] + deltas[count / 2]) / 2,
                (int) Arrays.stream(deltas).filter(delta -> delta > 0).count());
    }

    static Metrics summarize(List<Frame> tape, Config config) {
        return run(tape, config, false).metrics();
    }

    static Run evaluate(List<Frame> tape, Config config) {
        return run(tape, config, false, true, null);
    }

    static List<StudyPoint> study(List<Frame> tape, Config config) {
        var points = new ArrayList<StudyPoint>(tape.size());
        run(tape, config, false, false, points::add);
        return points;
    }

    private static Run run(List<Frame> tape, Config config, boolean capture) {
        return run(tape, config, capture, capture, null);
    }

    private static Run run(List<Frame> tape, Config config, boolean capture, boolean closeout, Consumer<StudyPoint> study) {
        Book book = new Book();
        WorkingQuote bid = new WorkingQuote(Side.BUY);
        WorkingQuote ask = new WorkingQuote(Side.SELL);
        var pending = new ArrayDeque<Decision>();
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
        double highWater = 0;
        double maxDrawdown = 0;
        int previous = 0;
        int delay = (config.latencyMs() + Tape.TICK_MS - 1) / Tape.TICK_MS;
        QuotePolicy policy = config.policy();
        QuoteSignal signals = new QuoteSignal();
        var control = InventoryControl.prepare(config, tape.size());

        for (Frame frame : tape) {
            int mid = frame.reference();
            int tick = frame.tick();
            int move = tick == 0 ? 0 : mid - previous;
            if (tick > 0) {
                inventoryRevaluation += (long) inventory * move;
            }
            var liquidity = frame.liquidity();
            if (liquidity.refresh()) {
                for (long id : background) {
                    book.cancel(id);
                }
                background.clear();
                for (Side side : Side.values()) {
                    for (int offset : new int[]{liquidity.inside(), liquidity.middle(), liquidity.outside()}) {
                        long id = book.post(side, mid - side.sign * offset, liquidity.depth(), false);
                        if (id != 0) {
                            background.add(id);
                        }
                    }
                }
            }
            previous = mid;

            // Decisions observe the current reference and previous inventory before incoming flow.
            int tilt = Math.clamp(inventory * config.skew() / 4, -10, 10);
            QuoteSignal.Reading signal = signals.read(policy.adaptiveMode());
            int center = mid + signal.centerShift();
            int dueTick = tick + delay;
            var reading = control == null ? null : control.read(dueTick, inventory);
            Double bidDistance = reading == null ? Double.valueOf(config.halfSpread()) : reading.bidDistance();
            Double askDistance = reading == null ? Double.valueOf(config.halfSpread()) : reading.askDistance();
            var decision = new Decision(tick, dueTick, inventory,
                    target(center, Side.BUY, bidDistance, signal.extraSpread() + tilt),
                    target(center, Side.SELL, askDistance, signal.extraSpread() - tilt),
                    policy.orderSize(), signal, reading);
            pending.add(decision);
            Arrival arrival = null;
            while (!pending.isEmpty() && pending.peek().dueTick() <= tick) {
                Decision due = pending.remove();
                QuoteUpdate bidUpdate = bid.update(book, due.bid(), inventory, tick, policy, capture);
                QuoteUpdate askUpdate = ask.update(book, due.ask(), inventory, tick, policy, capture);
                if (capture) arrival = new Arrival(due, bidUpdate, askUpdate);
            }

            // Capture the live quotes after due updates and before the aggressor can remove them.
            Integer bidBefore = capture ? bid.activePrice(book) : null;
            Integer askBefore = capture ? ask.activePrice(book) : null;
            WorkingQuote resting = frame.aggressor() == Side.BUY ? ask : bid;
            Integer restingPrice = frame.aggressor() == Side.BUY ? askBefore : bidBefore;
            int aheadBefore = capture ? book.ahead(resting.id) : 0;
            int limit = mid + frame.aggressor().sign * frame.reach();
            int executedAtBetterPrices = 0;
            int makerFilled = 0;
            var trades = book.take(frame.aggressor(), limit, frame.size());
            int unmatched = frame.size();
            for (Book.Trade trade : trades) {
                unmatched -= trade.size();
                if (!trade.strategy()) {
                    if (restingPrice != null && (trade.price() - restingPrice) * frame.aggressor().sign < 0) {
                        executedAtBetterPrices += trade.size();
                    }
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
                makerFilled += trade.size();

                int futureTick = tick + MARKOUT_TICKS;
                Integer future = futureTick < tape.size() ? tape.get(futureTick).reference() : null;
                Integer markout = future == null ? null : trade.makerSide().sign * (future - trade.price());
                if (markout != null) {
                    totalMarkout += (long) markout * trade.size();
                    markedVolume += trade.size();
                }
                if (capture) {
                    fills.add(new Fill(tick, trade.makerSide(), trade.price(), trade.size(), mid, future,
                            markout, frame.informed(), trade.restingId(), aheadBefore));
                }
            }

            signals.observe(frame, move);
            double pnl = equity(cash, inventory, mid);
            highWater = Math.max(highWater, pnl);
            maxDrawdown = Math.max(maxDrawdown, highWater - pnl);
            if (study != null) study.accept(new StudyPoint(pnl, inventory, makerFilled));
            if (capture) {
                points.add(new Point(tick, mid, pnl, inventory,
                        bid.activePrice(book), ask.activePrice(book), book.ahead(bid.id), book.ahead(ask.id),
                        frame.aggressor(), frame.size(), frame.informed(), frame.regime(), liquidity.refresh(),
                        book.depth(Side.BUY, 5), book.depth(Side.SELL, 5),
                        new Sweep(bidBefore, askBefore, limit, aheadBefore, executedAtBetterPrices,
                                makerFilled, resting.rejected),
                        new Trace(decision, arrival, bid.state(book), ask.state(book), List.copyOf(trades), unmatched,
                                new Accounting(cash, executionEdge, inventoryRevaluation, fees / 10_000.0))));
            }
        }

        int finalReference = tape.getLast().reference();
        double pnl = equity(cash, inventory, finalReference);
        var terminal = closeout ? TerminalBook.capture(book, finalReference, inventory) : null;
        Double meanMarkout = markedVolume == 0 ? null : (double) totalMarkout / markedVolume;
        return new Run(config, List.copyOf(points), List.copyOf(fills),
                new Metrics(fillCount, volume, pnl, meanMarkout, markedVolume, peak, inventory, fees / 10_000.0,
                        executionEdge, inventoryRevaluation, maxDrawdown), capture ? Diagnostics.analyze(points, fills) : null,
                capture ? terminal : null, closeout ? terminal.closeout(pnl, TerminalBook.RESEARCH_TAKER_BPS) : null);
    }

    private static Integer target(int center, Side side, Double modelDistance, int adjustment) {
        if (modelDistance == null) return null;
        int distance = Math.max(1, (int) Math.ceil(modelDistance + adjustment));
        return center - side.sign * distance;
    }

    private static double equity(long cash, int inventory, int reference) {
        return (cash + (long) inventory * reference * 10_000) / 10_000.0;
    }
}

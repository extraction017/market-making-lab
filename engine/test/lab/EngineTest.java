package lab;

import java.util.Objects;

import static lab.Book.Side.BUY;
import static lab.Book.Side.SELL;
import static lab.Tape.Scenario.*;

public final class EngineTest {
    private static final Simulator.Config TIGHT = new Simulator.Config(2, 0, 0, 0);
    private static final Simulator.Config WIDE = new Simulator.Config(5, 0, 0, 0);

    public static void main(String[] args) throws Exception {
        priceTimeAndPartialFills();
        cancelsAndPostOnly();
        seedAndCounterfactual();
        guidedSweepCapturesPriority();
        accountingAndMarkouts();
        lessonsDemonstrateTradeOffs();
        batchMatchesIndividualRun();
        jsonEscapesControlCharacters();
        ResearchTest.run();
        SimulationExpansionTest.run();
        InventoryControlTest.run();
        ExperimentCliTest.run();
        StockReplayTest.run();
        System.out.println("31 engine checks passed");
    }

    private static void priceTimeAndPartialFills() {
        var book = new Book();
        long worse = book.post(SELL, 104, 7, false);
        long first = book.post(SELL, 101, 2, false);
        long second = book.post(SELL, 101, 4, true);
        equal(2, book.ahead(second));
        var trades = book.take(BUY, 104, 3);
        equal(2, trades.size());
        equal(first, trades.get(0).restingId());
        equal(second, trades.get(1).restingId());
        equal(1, trades.get(1).size());
        equal(3, book.depth(SELL, 2).getFirst().ownSize());
        equal(0, book.ahead(second));
        equal(0, book.take(BUY, 100, 8).size());
        trades = book.take(BUY, 104, 8);
        equal(second, trades.getFirst().restingId());
        equal(worse, trades.getLast().restingId());
        equal(2, book.depth(SELL, 1).getFirst().size());
    }

    private static void cancelsAndPostOnly() {
        var book = new Book();
        long ahead = book.post(BUY, 98, 3, false);
        long mine = book.post(BUY, 98, 2, true);
        equal(0L, book.post(SELL, 98, 2, true));
        book.cancel(ahead);
        book.cancel(ahead);
        equal(0, book.ahead(mine));
        equal(mine, book.take(SELL, 98, 2).getFirst().restingId());
        equal(null, book.best(BUY));
    }

    private static void seedAndCounterfactual() {
        var first = Simulator.compare(ADVERSE, 42, TIGHT, WIDE);
        equal(first, Simulator.compare(ADVERSE, 42, TIGHT, WIDE));
        require(!first.equals(Simulator.compare(ADVERSE, 43, TIGHT, WIDE)), "A new seed changes the tape");
        for (var point : first.baseline().points()) {
            var other = first.variant().points().get(point.tick());
            equal(point.reference(), other.reference());
            equal(point.flowSize(), other.flowSize());
            equal(point.aggressor(), other.aggressor());
            equal(point.sweep().limit(), other.sweep().limit());
        }
        var identical = Simulator.compare(ADVERSE, 42, TIGHT, TIGHT);
        equal(identical.baseline(), identical.variant());
    }

    private static void guidedSweepCapturesPriority() {
        var comparison = Simulator.compare(ADVERSE, 42, TIGHT, WIDE);
        var baseline = comparison.baseline();
        var variant = comparison.variant();
        var informedBuy = baseline.points().get(8);
        equal(BUY, informedBuy.aggressor());
        equal(10_002, informedBuy.sweep().limit());
        equal(10_002, informedBuy.sweep().askBefore());
        equal(null, informedBuy.quoteAsk());
        equal(4, informedBuy.sweep().makerFilled());
        var widerAsk = variant.points().get(8).sweep();
        equal(10_005, widerAsk.askBefore());
        equal(0, widerAsk.makerFilled());

        var queuedSell = variant.points().get(72);
        equal(SELL, queuedSell.aggressor());
        equal(queuedSell.sweep().limit(), queuedSell.sweep().bidBefore());
        equal(3, queuedSell.sweep().queueAheadBefore());
        equal(2, queuedSell.flowSize());
        equal(0, queuedSell.sweep().executedAtBetterPrices());
        equal(0, queuedSell.sweep().makerFilled());

        var deeper = Simulator.compare(ADVERSE, 42, TIGHT, new Simulator.Config(6, 0, 0, 0)).variant().points().get(19);
        equal(deeper.sweep().limit(), deeper.sweep().askBefore());
        equal(deeper.flowSize(), deeper.sweep().executedAtBetterPrices());
        equal(0, deeper.sweep().makerFilled());

        var delayed = Simulator.compare(ADVERSE, 42, TIGHT, new Simulator.Config(1, 2000, 5, 0)).variant();
        equal(null, delayed.points().get(6).sweep().askBefore());
        equal(false, delayed.points().get(6).sweep().quoteRejected());
        equal(null, delayed.points().get(10).sweep().askBefore());
        equal(true, delayed.points().get(10).sweep().quoteRejected());

        for (var fill : variant.fills()) {
            var sweep = variant.points().get(fill.tick()).sweep();
            equal(fill.price(), fill.side() == BUY ? sweep.bidBefore() : sweep.askBefore());
            equal(fill.size(), sweep.makerFilled());
            equal(fill.queueAheadBefore(), sweep.queueAheadBefore());
        }
    }

    private static void accountingAndMarkouts() {
        var config = new Simulator.Config(2, 500, 2, 3);
        var run = Simulator.compare(INVENTORY, 42, config, WIDE).baseline();
        long cash = 0;
        int net = 0;
        long weightedMarkout = 0;
        int markedVolume = 0;
        int volume = 0;
        for (var fill : run.fills()) {
            int signedSize = fill.side().sign * fill.size();
            net += signedSize;
            cash -= (long) fill.price() * (signedSize * 10_000L + fill.size() * config.feeBps());
            volume += fill.size();
            int horizon = fill.tick() + Simulator.MARKOUT_TICKS;
            if (horizon >= run.points().size()) {
                equal(null, fill.markout());
                continue;
            }
            int future = run.points().get(horizon).reference();
            equal(future, fill.futureReference());
            equal(fill.side().sign * (future - fill.price()), fill.markout());
            weightedMarkout += (long) fill.markout() * fill.size();
            markedVolume += fill.size();
        }
        var metrics = run.metrics();
        equal(volume, metrics.volume());
        equal(net, metrics.finalInventory());
        equal(markedVolume, metrics.markedVolume());
        var end = run.points().getLast();
        equal(cash / 10_000.0 + net * end.reference(), metrics.pnl(), .000001);
        equal((double) weightedMarkout / markedVolume, metrics.markout());
        equal(metrics.executionEdge() + metrics.inventoryRevaluation() - metrics.fees(), metrics.pnl(), .000001);
    }

    private static void lessonsDemonstrateTradeOffs() {
        var adverse = Simulator.compare(ADVERSE, 42, TIGHT, WIDE);
        require(adverse.baseline().metrics().volume() > adverse.variant().metrics().volume(), "Tight quotes fill more");
        require(adverse.baseline().metrics().markout() < 0, "Informed flow penalizes tight quotes");
        require(adverse.baseline().metrics().pnl() < adverse.variant().metrics().pnl(), "More fills can hurt P&L");

        var queue = Simulator.compare(QUEUE, 42, TIGHT, new Simulator.Config(1, 0, 0, 0));
        equal(8, queue.baseline().points().getFirst().bidAhead());
        equal(0, queue.variant().points().getFirst().bidAhead());

        var inventory = Simulator.compare(INVENTORY, 42, TIGHT, new Simulator.Config(2, 0, 3, 0));
        require(inventory.variant().metrics().peakInventory() < inventory.baseline().metrics().peakInventory(), "Skew limits inventory");

        var latency = Simulator.compare(LATENCY, 42, TIGHT, new Simulator.Config(2, 750, 0, 0));
        equal(null, latency.variant().points().get(2).quoteBid());
        equal(latency.baseline().points().getFirst().quoteBid(), latency.variant().points().get(3).quoteBid());
        require(latency.variant().metrics().markout() < latency.baseline().metrics().markout(), "Stale quotes worsen markout in the demo");
    }

    private static void batchMatchesIndividualRun() {
        var batch = Simulator.batch(ADVERSE, 42, 4, TIGHT, WIDE);
        var comparison = Simulator.compare(ADVERSE, 42, TIGHT, WIDE);
        var first = batch.seeds().getFirst();
        equal(42L, first.seed());
        equal(comparison.variant().metrics().pnl() - comparison.baseline().metrics().pnl(), first.delta());
        equal(4, batch.seeds().size());
    }

    private static void jsonEscapesControlCharacters() {
        equal("\"a\\\"b\\\\c\\u000a\"", Json.encode("a\"b\\c\n"));
    }

    private static void equal(Object expected, Object actual) {
        require(Objects.equals(expected, actual), "Expected " + expected + ", got " + actual);
    }

    private static void equal(double expected, double actual, double epsilon) {
        require(Math.abs(expected - actual) < epsilon, "Expected " + expected + ", got " + actual);
    }

    private static void require(boolean passed, String message) {
        if (!passed) {
            throw new AssertionError(message);
        }
    }
}

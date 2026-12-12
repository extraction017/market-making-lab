package lab;

import java.util.List;
import java.util.Objects;

import static lab.Book.Side.BUY;
import static lab.Book.Side.SELL;
import static lab.Tape.Scenario.INVENTORY;

final class InventoryControlTest {
    static void run() {
        modelMatchesTerminalConditionAndSymmetry();
        delayedDecisionsRespectConstraints();
        closeoutUsesOnlyExternalDepth();
        closeoutSweepHonorsSearchVolumeAndHoldout();
    }

    private static void modelMatchesTerminalConditionAndSymmetry() {
        var config = new Simulator.Config(2, 0, 0, 0, new QuotePolicy(4, 20, 1, 0, 0, 5));
        var model = InventoryControl.prepare(config, Tape.LENGTH);
        var terminal = model.read(Tape.LENGTH - 1, 4);
        equal(0, terminal.remainingMs());
        close(2 + .25 * 5 / 20 * (25 - 16), terminal.bidDistance());
        close(2 + .25 * 5 / 20 * (9 - 16), terminal.askDistance());
        var early = model.read(0, 4);
        var mirrored = model.read(0, -4);
        close(early.bidDistance(), mirrored.askDistance());
        close(early.askDistance(), mirrored.bidDistance());
        require(early.bidDistance() > early.askDistance(), "Long inventory should favor selling");
        require(Math.abs(terminal.bidDistance() - early.bidDistance()) > .01, "Quotes should change with the horizon");
        equal(null, model.read(0, 20).bidDistance());
        equal(null, model.read(0, -20).askDistance());
        var extreme = InventoryControl.prepare(new Simulator.Config(1, 0, 0, 0,
                new QuotePolicy(25, 200, 1, 0, 0, 10)), MarketProgram.MAX_STEPS);
        require(Double.isFinite(extreme.read(0, 199).bidDistance()), "Extreme state must retain finite quote offsets");
    }

    private static void delayedDecisionsRespectConstraints() {
        var config = new Simulator.Config(1, 750, 0, 0, new QuotePolicy(4, 3, 1, 0, 0, 5));
        var replay = Simulator.compare(INVENTORY, 42, config, config);
        var first = replay.variant().points().getFirst().trace().decision();
        equal((Tape.LENGTH - 1 - first.dueTick()) * Tape.TICK_MS, first.control().remainingMs());
        require(replay.variant().metrics().peakInventory() <= 3, "Arrival-time resizing must enforce the cap");
        var constrainedDecision = replay.variant().points().stream().map(point -> point.trace().decision())
                .filter(decision -> decision.inventory() == 3).findFirst().orElseThrow();
        equal(null, constrainedDecision.bid());
        equal(replay.manifest(), Simulator.compare(INVENTORY, 42, config, config).manifest());

        var defaultCap = new QuotePolicy(4, 0, 1, 0, 0, 2);
        equal(20, defaultCap.effectiveLimit());
        equal(0, defaultCap.capacity(SELL, -20));
        var changed = Research.Parameter.SIZE.apply(config, 2);
        equal(config.policy().inventoryRisk(), changed.policy().inventoryRisk());
    }

    private static void closeoutUsesOnlyExternalDepth() {
        var book = new Book();
        book.post(BUY, 9_999, 9, true);
        book.post(BUY, 9_999, 2, false);
        book.post(BUY, 9_996, 3, false);
        book.post(SELL, 10_002, 2, false);
        var sell = TerminalBook.capture(book, 10_000, 6).closeout(100, 1);
        equal(5, sell.closedUnits());
        equal(1, sell.residualUnits());
        equal(-14L, sell.executionEdge());
        close((2 * 9_999 + 3 * 9_996) / 10_000.0, sell.fees());
        close(100 - 14 - sell.fees(), sell.pnl());
        var buy = TerminalBook.capture(book, 10_000, -1).closeout(100, 0);
        equal(1, buy.closedUnits());
        close(98, buy.pnl());
        equal(List.of(new TerminalBook.Level(9_999, 2), new TerminalBook.Level(9_996, 3)),
                TerminalBook.capture(book, 10_000, 6).bids());
    }

    private static void closeoutSweepHonorsSearchVolumeAndHoldout() {
        var baseline = new Simulator.Config(2, 0, 0, 0, new QuotePolicy(4, 20, 1, 0));
        var risk = new Research.Axis(Research.Parameter.INVENTORY_RISK, 0, 4, 2);
        var spread = new Research.Axis(Research.Parameter.SPREAD, 2, 4, 1);
        var result = Research.run(new Research.Design(INVENTORY, 42, 8, 8, baseline, baseline, risk, spread,
                Research.Objective.MEAN_CLOSEOUT, null, 70));
        require(result.cells().stream().anyMatch(cell -> !cell.eligible()), "The grid must retain ineligible cells");
        require(result.selected().eligible() && result.selected().meanVolume() >= 70, "Selection must enforce volume");
        for (var cell : result.cells()) {
            if (cell.eligible()) require(result.selected().search().closeoutPnl().mean() >= cell.search().closeoutPnl().mean(),
                    "Select the highest closeout mean among eligible cells");
        }
        var evidence = result.holdout().variants().getFirst();
        var replay = Simulator.compare(INVENTORY, evidence.seed(), baseline, result.selected().config()).variant();
        close(replay.closeout().pnl(), evidence.closeoutPnl());
        equal(replay.closeout().residualUnits(), evidence.residualUnits());
        var frontier = result.closeoutFrontier().stream()
                .filter(point -> point.x() == result.selected().x() && point.y() == result.selected().y()).findFirst().orElseThrow();
        close(result.selected().variants().stream().mapToDouble(Research.Observation::closeoutPnl).average().orElseThrow(),
                frontier.meanPnl());
        try {
            Research.run(new Research.Design(INVENTORY, 42, 8, 8, baseline, baseline, risk, spread,
                    Research.Objective.MEAN_CLOSEOUT, null, 12_000));
            throw new AssertionError("A sweep with no feasible search cell must fail");
        } catch (Research.NoEligibleCell expected) {
            require(expected.getMessage().contains("highest search mean"), "Return the observed participation ceiling");
        }
    }

    private static void close(double expected, double actual) {
        require(Math.abs(expected - actual) < 1e-8, "Expected " + expected + ", got " + actual);
    }

    private static void equal(Object expected, Object actual) {
        require(Objects.equals(expected, actual), "Expected " + expected + ", got " + actual);
    }

    private static void require(boolean passed, String message) {
        if (!passed) throw new AssertionError(message);
    }
}

package lab;

import java.util.ArrayList;
import java.util.Objects;

import static lab.Book.Side.BUY;
import static lab.Book.Side.SELL;
import static lab.Tape.Scenario.ADVERSE;
import static lab.Tape.Scenario.QUEUE;
import static lab.Tape.Scenario.REGIME;

final class SimulationExpansionTest {
    private static final Simulator.Config TIGHT = new Simulator.Config(2, 0, 0, 0);
    private static final Simulator.Config WIDE = new Simulator.Config(5, 0, 0, 0);

    static void run() {
        capacityAndRefresh();
        signalsUseOnlyEarlierEvents();
        regimesPreserveSharedInputStreams();
        stressCasesReproduce();
        attributionReconciles();
        eventWindowsAreDisjoint();
        auditReconcilesAndFingerprintsAreStable();
        frontierUsesSearchObservations();
    }

    private static void capacityAndRefresh() {
        var limits = new QuotePolicy(8, 3, 1, 0);
        equal(0, limits.capacity(BUY, 3));
        equal(6, limits.capacity(SELL, 3));
        var capped = new Simulator.Config(2, 750, 0, 0, limits);
        var comparison = Simulator.compare(ADVERSE, 42, TIGHT, capped);
        require(comparison.variant().metrics().peakInventory() <= 3, "Position limit must bind with delayed quotes");
        require(comparison.variant().points().stream().flatMap(point -> point.trace().arrival() == null
                        ? java.util.stream.Stream.empty() : java.util.stream.Stream.of(point.trace().arrival().bid(), point.trace().arrival().ask()))
                .anyMatch(update -> update.action() == Simulator.QuoteAction.RISK_LIMITED), "A binding cap should appear in the trace");

        var refresh = new Simulator.Config(1, 0, 0, 0, new QuotePolicy(4, 0, 1, 250));
        var a = Simulator.compare(QUEUE, 42, refresh, refresh).baseline();
        var update = a.points().get(1).trace().arrival().bid();
        equal(Simulator.QuoteAction.REFRESHED, update.action());
        require(update.previous().id() != update.live().id(), "A refresh should create a new resting order");
    }

    private static void signalsUseOnlyEarlierEvents() {
        var config = new Simulator.Config(2, 0, 0, 0, new QuotePolicy(4, 0, 1, 0, 3));
        var comparison = Simulator.compare(ADVERSE, 42, TIGHT, config);
        var points = comparison.variant().points();
        equal(0, points.getFirst().trace().decision().signal().events());
        var current = points.get(16);
        var observation = current.trace().decision().signal();
        var previous = points.subList(8, 16);
        equal(8, observation.events());
        equal(previous.stream().mapToInt(Simulator.Point::flowSize).sum(), observation.totalUnits());
        equal(previous.stream().mapToInt(point -> point.aggressor().sign * point.flowSize()).sum(), observation.signedUnits());
        int center = current.reference() + observation.centerShift();
        int halfSpread = 2 + observation.extraSpread();
        equal(center - halfSpread, current.trace().decision().bid());
        equal(center + halfSpread, current.trace().decision().ask());
    }

    private static void regimesPreserveSharedInputStreams() {
        var original = MarketProgram.standard();
        var thin = MarketStress.Shock.THIN.apply(original);
        var controlTape = original.generate(91);
        var thinTape = thin.generate(91);
        equal(controlTape, original.generate(91));
        require(!controlTape.equals(original.generate(92)), "Changing the seed must change the tape");
        equal(controlTape.size(), thinTape.size());
        for (int tick = 0; tick < controlTape.size(); tick++) {
            var a = controlTape.get(tick);
            var b = thinTape.get(tick);
            equal(a.reference(), b.reference());
            equal(a.aggressor(), b.aggressor());
            equal(a.reach(), b.reach());
            equal(a.size(), b.size());
            equal(a.regime(), b.regime());
        }
        var preview = MarketPreview.run(original, 91);
        equal(48, preview.segments().get(1).start());
        equal(83, preview.segments().get(1).end());
        equal(controlTape.stream().mapToInt(Tape.Frame::size).sum(),
                preview.segments().stream().mapToInt(MarketPreview.Segment::incomingUnits).sum());
    }

    private static void stressCasesReproduce() {
        var market = MarketProgram.standard();
        var result = MarketStress.run(new MarketStress.Design(market, 42, 8, TIGHT, WIDE));
        equal(MarketStress.Shock.values().length, result.cases().size());
        var lower = result.cases().stream().filter(item -> item.shock() == MarketStress.Shock.THIN).findFirst().orElseThrow();
        var comparison = Simulator.compare(REGIME, lower.variants().getFirst().seed(), TIGHT, WIDE, lower.market());
        equal(comparison.baseline().metrics().pnl(), lower.baselines().getFirst().pnl());
        equal(comparison.variant().metrics().pnl(), lower.variants().getFirst().pnl());
        require(lower.meanPnlInterval().low() <= lower.meanPnlInterval().high(), "Stress interval should be ordered");
    }

    private static void attributionReconciles() {
        double[][] exact = {{0}, {2}, {4}, {10}};
        close(4, PolicyAttribution.shapley(exact, 2, 0)[0]);
        close(6, PolicyAttribution.shapley(exact, 2, 1)[0]);
        var variant = new Simulator.Config(5, 750, 0, 0);
        var report = PolicyAttribution.run(new PolicyAttribution.Design(ADVERSE, null, 42, 8, TIGHT, variant));
        equal(2, report.factors().size());
        equal(4, report.coalitions().size());
        equal(TIGHT, report.coalitions().getFirst().config());
        equal(variant, report.coalitions().getLast().config());
        for (var total : report.totals()) close(0, total.reconstructionError());
        var unchanged = PolicyAttribution.run(new PolicyAttribution.Design(ADVERSE, null, 42, 8, TIGHT, TIGHT));
        equal(1, unchanged.coalitions().size());
        equal(0, unchanged.factors().size());
        close(0, unchanged.totals().getFirst().difference().mean());
    }

    private static void eventWindowsAreDisjoint() {
        var design = new EventStudy.Design(ADVERSE, null, 42, 8, TIGHT, WIDE,
                EventStudy.Trigger.INFORMED_ORDER, 8, 4, 8, true);
        var result = EventStudy.run(design);
        equal(result, EventStudy.run(design));
        require(result.used() > 0, "Informed events should create full windows");
        equal(result.matched(), result.used() + result.clipped() + result.overlapped());
        for (var path : result.paths()) {
            var ticks = result.examples().stream().filter(item -> item.seed() == path.seed()).map(EventStudy.Example::tick).toList();
            equal(path.events(), ticks.size());
            for (int i = 1; i < ticks.size(); i++) {
                require(ticks.get(i) - design.lookback() > ticks.get(i - 1) + design.horizon(), "Windows must be disjoint within each seed");
            }
        }
        var evidence = result.examples().getFirst();
        var replay = Simulator.compare(ADVERSE, evidence.seed(), TIGHT, WIDE);
        var baseline = replay.baseline().points();
        double before = baseline.get(evidence.tick() - 1).pnl();
        close(baseline.get(evidence.tick() + 8).pnl() - before, evidence.baselinePnl());
        equal(baseline.get(evidence.tick()).sweep().makerFilled(), evidence.baselineFill());
        var empty = EventStudy.run(new EventStudy.Design(QUEUE, null, 42, 8, TIGHT, WIDE,
                EventStudy.Trigger.INFORMED_ORDER, 8, 4, 8, true));
        equal(0, empty.used());
        equal(null, empty.estimates().getFirst().pnlDelta());
    }

    private static void auditReconcilesAndFingerprintsAreStable() {
        var original = Simulator.compare(ADVERSE, 42, TIGHT, WIDE);
        var equalRules = Simulator.compare(ADVERSE, 42, TIGHT, TIGHT);
        equal(original.manifest(), Simulator.compare(ADVERSE, 42, TIGHT, WIDE).manifest());
        equal(original.manifest().tapeSha256(), equalRules.manifest().tapeSha256());
        equal(original.manifest().baselineSha256(), equalRules.manifest().baselineSha256());
        require(!original.manifest().variantSha256().equals(equalRules.manifest().variantSha256()), "The variant rule changes its fingerprint");
        equal(0, equalRules.audit().fillVolumeDivergences());
        equal(PairAudit.Matching.LIMIT_MISSED, original.audit().events().get(8).variant().matching());
        var steps = original.audit().events();
        for (var step : steps) {
            close(step.changeInGap(), step.execution() + step.revaluation() - step.fees());
        }
        close(original.variant().metrics().pnl() - original.baseline().metrics().pnl(), original.audit().cumulativeGap());
        var terminal = original.baseline().terminal();
        equal(original.baseline().metrics().finalInventory(), terminal.inventory());
        equal(original.baseline().points().getLast().reference(), terminal.reference());
        for (var level : original.baseline().points().getLast().bids()) {
            equal(level.size() - level.ownSize(), terminal.bids().stream()
                    .filter(item -> item.price() == level.price()).mapToInt(TerminalBook.Level::size).sum());
        }
    }

    private static void frontierUsesSearchObservations() {
        var design = new Research.Design(ADVERSE, 42, 8, 8, TIGHT, WIDE,
                new Research.Axis(Research.Parameter.SPREAD, 1, 6, 1),
                new Research.Axis(Research.Parameter.LATENCY, 0, 250, 250), Research.Objective.MEAN_PNL);
        var study = Research.run(design);
        equal(study.cells().size(), study.frontier().size());
        var efficient = new ArrayList<>(study.frontier().stream().filter(ResearchFrontier.Point::efficient).toList());
        require(!efficient.isEmpty(), "A finite grid has an efficient point");
        for (var item : efficient) {
            equal(0, item.dominators());
            var cell = study.cells().stream().filter(value -> value.x() == item.x() && value.y() == item.y()).findFirst().orElseThrow();
            close(cell.variants().stream().mapToDouble(Research.Observation::pnl).average().orElseThrow(), item.meanPnl());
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

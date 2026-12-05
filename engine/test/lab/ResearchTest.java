package lab;

import java.util.List;
import java.util.Objects;

import static lab.Research.Objective.MEAN_PNL;
import static lab.Research.Parameter.LATENCY;
import static lab.Research.Parameter.SPREAD;
import static lab.Tape.Scenario.ADVERSE;

final class ResearchTest {
    private static final Simulator.Config BASELINE = new Simulator.Config(2, 0, 0, 0);
    private static final Simulator.Config TEMPLATE = new Simulator.Config(5, 0, 1, 0);
    private static final Research.Axis SPREAD_AXIS = new Research.Axis(SPREAD, 2, 6, 2);
    private static final Research.Axis LATENCY_AXIS = new Research.Axis(LATENCY, 0, 250, 250);

    static void run() {
        deterministicSplitAndSelection();
        reconstructPairedEvidence();
        computeDistributionAndUncertainty();
        validateDesign();
    }

    private static void deterministicSplitAndSelection() {
        var design = new Research.Design(ADVERSE, 42, 8, 8, BASELINE, TEMPLATE, SPREAD_AXIS, LATENCY_AXIS, MEAN_PNL);
        var study = Research.run(design);
        equal(study, Research.run(design));
        equal(List.of(2, 4, 6), study.xValues());
        equal(List.of(0, 250), study.yValues());
        equal(6, study.cells().size());
        equal(42L, study.searchBaselines().getFirst().seed());
        equal(49L, study.searchBaselines().getLast().seed());
        equal(50L, study.holdout().firstSeed());
        equal(57L, study.holdout().variants().getLast().seed());
        var extended = new Research.Design(ADVERSE, 42, 8, 12, BASELINE, TEMPLATE, SPREAD_AXIS, LATENCY_AXIS, MEAN_PNL);
        equal(study.selected(), Research.run(extended).selected());
        for (var cell : study.cells()) {
            equal(1, cell.config().skew());
            equal(cell.x(), cell.config().halfSpread());
            equal(cell.y(), cell.config().latencyMs());
            double mean = cell.search().pnl().mean();
            if (mean > study.selected().search().pnl().mean()) {
                throw new AssertionError("Search missed a higher mean");
            }
        }
    }

    private static void reconstructPairedEvidence() {
        var design = new Research.Design(ADVERSE, 42, 8, 8, BASELINE, BASELINE, SPREAD_AXIS, LATENCY_AXIS, MEAN_PNL);
        var study = Research.run(design);
        var identical = study.cells().getFirst();
        equal(study.searchBaselines(), identical.variants());
        equal(0.0, identical.search().pnl().mean());
        equal(8, identical.search().ties());
        var seed = study.holdout().variants().getFirst().seed();
        var replay = Simulator.compare(ADVERSE, seed, BASELINE, study.selected().config());
        equal(replay.variant().metrics().pnl(), study.holdout().variants().getFirst().pnl());
        equal(replay.baseline().metrics().pnl(), study.holdout().baselines().getFirst().pnl());
        double high = 0;
        double drawdown = 0;
        for (var point : replay.variant().points()) {
            high = Math.max(high, point.pnl());
            drawdown = Math.max(drawdown, high - point.pnl());
        }
        equal(drawdown, study.holdout().variants().getFirst().drawdown());
        var summary = study.holdout().summary();
        double reconstructed = summary.meanExecution() + summary.meanRevaluation() - summary.meanFees();
        if (Math.abs(summary.pnl().mean() - reconstructed) > 1e-8) {
            throw new AssertionError("Paired accounting did not reconcile");
        }
    }

    private static void computeDistributionAndUncertainty() {
        double[] values = {10, 0, -10};
        var distribution = ResearchStatistics.describe(values);
        equal(-8.0, distribution.p10());
        equal(0.0, distribution.median());
        equal(10.0, distribution.standardDeviation());
        equal(-10.0, distribution.lowerTailMean());
        equal(null, ResearchStatistics.describe(new double[]{}));
        equal(new ResearchStatistics.Interval(3, 3), ResearchStatistics.bootstrapMean(new double[]{3, 3, 3}, 41));
        equal(ResearchStatistics.bootstrapMean(values, 11), ResearchStatistics.bootstrapMean(values, 11));
    }

    private static void validateDesign() {
        rejects(() -> new Research.Axis(SPREAD, 2, 5, 2));
        rejects(() -> new Research.Design(ADVERSE, 42, 8, 8, BASELINE, TEMPLATE, SPREAD_AXIS, SPREAD_AXIS, MEAN_PNL));
        rejects(() -> new Research.Design(ADVERSE, 999_999_985, 8, 8, BASELINE, TEMPLATE,
                SPREAD_AXIS, LATENCY_AXIS, MEAN_PNL));
    }

    private static void rejects(Runnable attempt) {
        try {
            attempt.run();
        } catch (IllegalArgumentException expected) {
            return;
        }
        throw new AssertionError("Expected validation failure");
    }

    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("Expected " + expected + ", got " + actual);
        }
    }
}

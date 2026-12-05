package lab;

import java.util.ArrayList;
import java.util.List;
import java.util.function.ToDoubleFunction;
import java.util.stream.IntStream;

import static lab.ResearchStatistics.Distribution;
import static lab.ResearchStatistics.Interval;

final class EventStudy {
    private static final long BOOTSTRAP_SALT = 0x70139fae8803dc18L;

    enum Trigger {
        INFORMED_ORDER, ORDINARY_ORDER, LARGE_ORDER, REFERENCE_JUMP, BOOK_REFRESH, PHASE_START;

        boolean matches(List<Tape.Frame> tape, int tick, int threshold) {
            Tape.Frame current = tape.get(tick);
            return switch (this) {
                case INFORMED_ORDER -> current.informed() && current.size() > 0;
                case ORDINARY_ORDER -> !current.informed() && current.size() > 0;
                case LARGE_ORDER -> current.size() >= threshold;
                case REFERENCE_JUMP -> tick > 0 && Math.abs(current.reference() - tape.get(tick - 1).reference()) >= threshold;
                case BOOK_REFRESH -> current.liquidity().refresh();
                case PHASE_START -> current.regime() >= 0 && (tick == 0 || current.regime() != tape.get(tick - 1).regime());
            };
        }

        int direction(List<Tape.Frame> tape, int tick) {
            return this == REFERENCE_JUMP ? Integer.signum(tape.get(tick).reference() - tape.get(tick - 1).reference())
                    : tape.get(tick).aggressor().sign;
        }
    }

    record Design(Tape.Scenario scenario, MarketProgram market, long firstSeed, int count,
                  Simulator.Config baseline, Simulator.Config variant, Trigger trigger, int threshold,
                  int lookback, int horizon, boolean signed) {
        Design {
            if (count < 8 || count > 40 || firstSeed < 0 || firstSeed > 999_999_999L - count + 1
                    || threshold < 1 || threshold > 40 || lookback < 0 || lookback > 16 || horizon < 1 || horizon > 32) {
                throw new IllegalArgumentException("Invalid event study settings");
            }
        }
    }

    record Outcome(int offset, double referenceMove, double baselinePnl, double variantPnl,
                   double pnlDelta, double baselineInventory, double variantInventory) {}
    record Example(long seed, int tick, int direction, int size, int reference, int baselineFill, int variantFill,
                   double baselinePnl, double variantPnl, double referenceMove) {}
    record SeedPath(long seed, int events, List<Outcome> path, double baselineFillShare, double variantFillShare) {}
    record Estimate(int offset, Double meanReferenceMove, Double meanBaselinePnl, Double meanVariantPnl,
                    Distribution pnlDelta, Interval interval, Double meanBaselineInventory, Double meanVariantInventory) {}
    record Report(Design design, int tickMs, int matched, int clipped, int overlapped, int used,
                  List<Example> examples, List<SeedPath> paths, List<Estimate> estimates) {}

    private EventStudy() {}

    static Report run(Design design) {
        var examples = new ArrayList<Example>();
        var paths = new ArrayList<SeedPath>();
        int matched = 0;
        int clipped = 0;
        int overlapped = 0;
        for (long seed = design.firstSeed(); seed < design.firstSeed() + design.count(); seed++) {
            var tape = Tape.generate(design.scenario(), seed, design.market());
            var events = new ArrayList<Integer>();
            int previous = Integer.MIN_VALUE / 2;
            for (int tick = 0; tick < tape.size(); tick++) {
                if (!design.trigger().matches(tape, tick, design.threshold())) continue;
                matched++;
                if (tick < design.lookback() || tick + design.horizon() >= tape.size()) {
                    clipped++;
                } else if (tick - design.lookback() <= previous + design.horizon()) {
                    overlapped++;
                } else {
                    events.add(tick);
                    previous = tick;
                }
            }
            if (events.isEmpty()) continue;
            List<Simulator.StudyPoint> baseline = Simulator.study(tape, design.baseline());
            List<Simulator.StudyPoint> variant = design.variant().equals(design.baseline()) ? baseline
                    : Simulator.study(tape, design.variant());
            var sample = summarize(seed, tape, baseline, variant, events, design, examples);
            paths.add(sample);
        }
        var estimates = IntStream.rangeClosed(-design.lookback(), design.horizon())
                .mapToObj(offset -> aggregate(offset, paths, design)).toList();
        return new Report(design, Tape.TICK_MS, matched, clipped, overlapped, examples.size(), List.copyOf(examples),
                List.copyOf(paths), estimates);
    }

    private static SeedPath summarize(long seed, List<Tape.Frame> tape, List<Simulator.StudyPoint> a,
                                      List<Simulator.StudyPoint> b, List<Integer> events, Design design,
                                      List<Example> examples) {
        int offsets = design.lookback() + design.horizon() + 1;
        double[][] sums = new double[offsets][5];
        int aFills = 0;
        int bFills = 0;
        for (int tick : events) {
            int direction = design.signed() ? design.trigger().direction(tape, tick) : 1;
            int startReference = tape.get(tick).reference();
            double aOrigin = tick == 0 ? 0 : a.get(tick - 1).pnl();
            double bOrigin = tick == 0 ? 0 : b.get(tick - 1).pnl();
            for (int offset = -design.lookback(); offset <= design.horizon(); offset++) {
                int now = tick + offset;
                double[] row = sums[offset + design.lookback()];
                row[0] += direction * (tape.get(now).reference() - startReference);
                row[1] += a.get(now).pnl() - aOrigin;
                row[2] += b.get(now).pnl() - bOrigin;
                row[3] += a.get(now).inventory();
                row[4] += b.get(now).inventory();
            }
            var frame = tape.get(tick);
            var aEvent = a.get(tick);
            var bEvent = b.get(tick);
            if (aEvent.makerSize() > 0) aFills++;
            if (bEvent.makerSize() > 0) bFills++;
            int terminal = tick + design.horizon();
            examples.add(new Example(seed, tick, direction, frame.size(), frame.reference(), aEvent.makerSize(),
                    bEvent.makerSize(), a.get(terminal).pnl() - aOrigin, b.get(terminal).pnl() - bOrigin,
                    direction * (tape.get(terminal).reference() - startReference)));
        }
        int n = events.size();
        var path = IntStream.range(0, offsets).mapToObj(index -> {
            double[] row = sums[index];
            return new Outcome(index - design.lookback(), row[0] / n, row[1] / n, row[2] / n,
                    (row[2] - row[1]) / n, row[3] / n, row[4] / n);
        }).toList();
        return new SeedPath(seed, n, path, (double) aFills / n, (double) bFills / n);
    }

    private static Estimate aggregate(int offset, List<SeedPath> seeds, Design design) {
        if (seeds.isEmpty()) return new Estimate(offset, null, null, null, null, null, null, null);
        var values = seeds.stream().map(seed -> seed.path().get(offset + design.lookback())).toList();
        var differences = values.stream().mapToDouble(Outcome::pnlDelta).toArray();
        return new Estimate(offset, mean(values, Outcome::referenceMove), mean(values, Outcome::baselinePnl),
                mean(values, Outcome::variantPnl), ResearchStatistics.describe(differences),
                ResearchStatistics.bootstrapMean(differences, design.firstSeed() ^ BOOTSTRAP_SALT),
                mean(values, Outcome::baselineInventory), mean(values, Outcome::variantInventory));
    }

    private static double mean(List<Outcome> values, ToDoubleFunction<Outcome> getter) {
        return values.stream().mapToDouble(getter).average().orElseThrow();
    }
}

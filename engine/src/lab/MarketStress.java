package lab;

import java.util.ArrayList;
import java.util.List;
import java.util.function.UnaryOperator;

import static lab.MarketProgram.Phase;
import static lab.Research.Observation;
import static lab.ResearchStatistics.Distribution;
import static lab.ResearchStatistics.Interval;

final class MarketStress {
    enum Shock {
        CONTROL(phase -> phase),
        THIN(phase -> phase.liquidity(Math.max(1, phase.depth() / 2), phase.inside(), phase.refreshSteps())),
        SLOW_REPLENISHMENT(phase -> phase.liquidity(phase.depth(), phase.inside(), Math.min(24, phase.refreshSteps() * 2))),
        WIDE_BOOK(phase -> phase.liquidity(phase.depth(), Math.min(15, phase.inside() + 3), phase.refreshSteps())),
        HIGH_VOLATILITY(phase -> phase.prices(phase.drift(), Math.min(12, phase.volatility() * 2 + 1))),
        FORCED_BUY(phase -> phase.flow(90, phase.maxOrder(), phase.maxReach(), 0)),
        FORCED_SELL(phase -> phase.flow(10, phase.maxOrder(), phase.maxReach(), 0)),
        HEAVY_ORDERS(phase -> phase.flow(phase.buyShare(), Math.min(40, phase.maxOrder() * 2),
                phase.maxReach(), phase.informedShare())),
        DEEP_SWEEPS(phase -> phase.flow(phase.buyShare(), phase.maxOrder(),
                Math.min(30, phase.maxReach() + 4), phase.informedShare())),
        REVERSED_TREND(phase -> phase.prices(-phase.drift(), phase.volatility()));

        private final UnaryOperator<Phase> transform;

        Shock(UnaryOperator<Phase> transform) {
            this.transform = transform;
        }

        MarketProgram apply(MarketProgram program) {
            return new MarketProgram(program.phases().stream().map(transform).toList());
        }
    }

    record Design(MarketProgram market, long firstSeed, int count, Simulator.Config baseline, Simulator.Config variant) {
        Design {
            if (count < 8 || count > 40 || firstSeed < 0 || firstSeed > 999_999_999L - count + 1) {
                throw new IllegalArgumentException("Invalid stress seed range");
            }
        }
    }

    record Absolute(Distribution pnl, Distribution drawdown, Distribution volume, Distribution peakInventory) {}
    record StressCase(Shock shock, MarketProgram market, Absolute baseline, Absolute variant,
                      Research.Summary paired, Interval meanPnlInterval,
                      List<Observation> baselines, List<Observation> variants) {}
    record Result(Design design, List<StressCase> cases) {}

    private MarketStress() {}

    static Result run(Design design) {
        var results = new ArrayList<StressCase>(Shock.values().length);
        for (Shock shock : Shock.values()) {
            MarketProgram market = shock.apply(design.market());
            var baselines = new ArrayList<Observation>(design.count());
            var variants = new ArrayList<Observation>(design.count());
            double[] deltas = new double[design.count()];
            for (int i = 0; i < design.count(); i++) {
                long seed = design.firstSeed() + i;
                var tape = market.generate(seed);
                var baseline = Observation.from(seed, Simulator.summarize(tape, design.baseline()));
                var variant = design.baseline().equals(design.variant()) ? baseline
                        : Observation.from(seed, Simulator.summarize(tape, design.variant()));
                baselines.add(baseline);
                variants.add(variant);
                deltas[i] = variant.pnl() - baseline.pnl();
            }
            // Use identical bootstrap index draws across cases for easier paired interpretation.
            Interval interval = ResearchStatistics.bootstrapMean(deltas, design.firstSeed() ^ 0x7ae193fe001c04b3L);
            results.add(new StressCase(shock, market, describe(baselines), describe(variants),
                    Research.summarize(baselines, variants), interval, List.copyOf(baselines), List.copyOf(variants)));
        }
        return new Result(design, List.copyOf(results));
    }

    private static Absolute describe(List<Observation> items) {
        return new Absolute(
                ResearchStatistics.describe(items.stream().mapToDouble(Observation::pnl).toArray()),
                ResearchStatistics.describe(items.stream().mapToDouble(Observation::drawdown).toArray()),
                ResearchStatistics.describe(items.stream().mapToDouble(Observation::volume).toArray()),
                ResearchStatistics.describe(items.stream().mapToDouble(Observation::peakInventory).toArray()));
    }
}

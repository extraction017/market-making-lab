package lab;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.ToDoubleFunction;
import java.util.stream.IntStream;

import static lab.ResearchStatistics.Distribution;
import static lab.ResearchStatistics.Interval;
import static lab.Simulator.Config;
import static lab.Simulator.Metrics;

final class Research {
    private static final long BOOTSTRAP_SALT = 0x54f41e29e413a7cdL;
    private static final double EPSILON = 1e-8;

    enum Parameter {
        SPREAD(1, 12), LATENCY(0, 2000), SKEW(0, 5), FEE(0, 5),
        SIZE(1, 25), POSITION_LIMIT(0, 200), REPRICE(1, 10), MAX_AGE(0, 5000), ADAPTATION(0, 3);

        final int min;
        final int max;

        Parameter(int min, int max) {
            this.min = min;
            this.max = max;
        }

        Config apply(Config config, int value) {
            var policy = config.policy();
            return switch (this) {
                case SPREAD -> new Config(value, config.latencyMs(), config.skew(), config.feeBps(), policy);
                case LATENCY -> new Config(config.halfSpread(), value, config.skew(), config.feeBps(), policy);
                case SKEW -> new Config(config.halfSpread(), config.latencyMs(), value, config.feeBps(), policy);
                case FEE -> new Config(config.halfSpread(), config.latencyMs(), config.skew(), value, policy);
                case SIZE -> withPolicy(config, new QuotePolicy(value, policy.positionLimit(),
                        policy.repriceTicks(), policy.maxQuoteAgeMs(), policy.adaptiveMode()));
                case POSITION_LIMIT -> withPolicy(config, new QuotePolicy(policy.orderSize(), value,
                        policy.repriceTicks(), policy.maxQuoteAgeMs(), policy.adaptiveMode()));
                case REPRICE -> withPolicy(config, new QuotePolicy(policy.orderSize(), policy.positionLimit(),
                        value, policy.maxQuoteAgeMs(), policy.adaptiveMode()));
                case MAX_AGE -> withPolicy(config, new QuotePolicy(policy.orderSize(), policy.positionLimit(),
                        policy.repriceTicks(), value, policy.adaptiveMode()));
                case ADAPTATION -> withPolicy(config, new QuotePolicy(policy.orderSize(), policy.positionLimit(),
                        policy.repriceTicks(), policy.maxQuoteAgeMs(), value));
            };
        }

        private Config withPolicy(Config config, QuotePolicy policy) {
            return new Config(config.halfSpread(), config.latencyMs(), config.skew(), config.feeBps(), policy);
        }

        int value(Config config) {
            return switch (this) {
                case SPREAD -> config.halfSpread();
                case LATENCY -> config.latencyMs();
                case SKEW -> config.skew();
                case FEE -> config.feeBps();
                case SIZE -> config.policy().orderSize();
                case POSITION_LIMIT -> config.policy().positionLimit();
                case REPRICE -> config.policy().repriceTicks();
                case MAX_AGE -> config.policy().maxQuoteAgeMs();
                case ADAPTATION -> config.policy().adaptiveMode();
            };
        }
    }

    enum Objective {
        MEAN_PNL, LOWER_TAIL, DRAWDOWN;

        double score(Summary summary) {
            return switch (this) {
                case MEAN_PNL -> summary.pnl().mean();
                case LOWER_TAIL -> summary.pnl().lowerTailMean();
                case DRAWDOWN -> -summary.drawdown().mean();
            };
        }
    }

    record Axis(Parameter parameter, int start, int end, int step) {
        Axis {
            if (start < parameter.min || end > parameter.max || end < start || step < 1 ||
                    (end - start) % step != 0 || (end - start) / step > 11) {
                throw new IllegalArgumentException("Axis must contain up to 12 evenly spaced values in range");
            }
        }

        List<Integer> values() {
            return IntStream.rangeClosed(0, (end - start) / step)
                    .mapToObj(index -> start + step * index).toList();
        }
    }

    record Design(Tape.Scenario scenario, long firstSeed, int searchCount, int holdoutCount, Config baseline,
                  Config template, Axis x, Axis y, Objective objective, MarketProgram market) {
        Design(Tape.Scenario scenario, long firstSeed, int searchCount, int holdoutCount, Config baseline,
               Config template, Axis x, Axis y, Objective objective) {
            this(scenario, firstSeed, searchCount, holdoutCount, baseline, template, x, y, objective, null);
        }

        Design {
            if (firstSeed < 0 || firstSeed > 999_999_999L - searchCount - holdoutCount + 1 ||
                    searchCount < 8 || searchCount > 80 || holdoutCount < 8 || holdoutCount > 80) {
                throw new IllegalArgumentException("Choose 8 to 80 seeds per split within the supported seed range");
            }
            if (x.parameter() == y.parameter() || x.values().size() * y.values().size() > 96) {
                throw new IllegalArgumentException("Choose two distinct axes with at most 96 configurations");
            }
        }

        long firstHoldoutSeed() {
            return firstSeed + searchCount;
        }
    }

    record Observation(long seed, double pnl, double drawdown, int volume, int peakInventory, Double markout,
                       double execution, double revaluation, double fees) {
        static Observation from(long seed, Metrics metrics) {
            return new Observation(seed, metrics.pnl(), metrics.maxDrawdown(), metrics.volume(),
                    metrics.peakInventory(), metrics.markout(), metrics.executionEdge(),
                    metrics.inventoryRevaluation(), metrics.fees());
        }
    }

    record Summary(Distribution pnl, Distribution drawdown, Distribution volume, Distribution peakInventory,
                   Distribution markout, double meanExecution, double meanRevaluation, double meanFees,
                   int wins, int ties, int losses) {}

    record Cell(int x, int y, Config config, Summary search, List<Observation> variants) {}
    record Holdout(long firstSeed, List<Observation> baselines, List<Observation> variants,
                   Summary summary, Interval meanPnlInterval) {}
    record Result(Design design, List<Integer> xValues, List<Integer> yValues,
                  List<Observation> searchBaselines, List<Cell> cells, Cell selected, Holdout holdout,
                  List<ResearchFrontier.Point> frontier) {}
    private record Sample(long seed, List<Tape.Frame> tape, Observation baseline) {}

    private Research() {}

    static Result run(Design design) {
        var search = sample(design, design.firstSeed(), design.searchCount());
        var baselines = search.stream().map(Sample::baseline).toList();
        var xValues = design.x().values();
        var yValues = design.y().values();
        var cells = new ArrayList<Cell>(xValues.size() * yValues.size());
        for (int y : yValues) {
            for (int x : xValues) {
                Config config = design.y().parameter().apply(design.x().parameter().apply(design.template(), x), y);
                var variants = evaluate(design, search, config);
                cells.add(new Cell(x, y, config, summarize(baselines, variants), variants));
            }
        }
        // Comparators operate only on the search split. Ties prefer less drawdown, then lower axis values.
        var rank = Comparator.<Cell>comparingDouble(cell -> design.objective().score(cell.search())).reversed()
                .thenComparingDouble(cell -> cell.search().drawdown().mean())
                .thenComparingInt(Cell::x).thenComparingInt(Cell::y);
        var selected = cells.stream().min(rank).orElseThrow();

        var holdoutSamples = sample(design, design.firstHoldoutSeed(), design.holdoutCount());
        var holdoutBaselines = holdoutSamples.stream().map(Sample::baseline).toList();
        var holdoutVariants = evaluate(design, holdoutSamples, selected.config());
        double[] deltas = differences(holdoutBaselines, holdoutVariants, Observation::pnl);
        long bootstrapSeed = design.firstHoldoutSeed() ^ BOOTSTRAP_SALT;
        var holdout = new Holdout(design.firstHoldoutSeed(), holdoutBaselines, holdoutVariants,
                summarize(holdoutBaselines, holdoutVariants), ResearchStatistics.bootstrapMean(deltas, bootstrapSeed));
        return new Result(design, xValues, yValues, baselines, List.copyOf(cells), selected, holdout, ResearchFrontier.build(cells));
    }

    private static List<Sample> sample(Design design, long firstSeed, int count) {
        var samples = new ArrayList<Sample>(count);
        for (long seed = firstSeed; seed < firstSeed + count; seed++) {
            var tape = Tape.generate(design.scenario(), seed, design.market());
            samples.add(new Sample(seed, tape,
                    Observation.from(seed, Simulator.summarize(tape, design.baseline()))));
        }
        return List.copyOf(samples);
    }

    private static List<Observation> evaluate(Design design, List<Sample> samples, Config config) {
        return samples.stream().map(sample -> config.equals(design.baseline()) ? sample.baseline()
                : Observation.from(sample.seed(), Simulator.summarize(sample.tape(), config))).toList();
    }

    static Summary summarize(List<Observation> baseline, List<Observation> variants) {
        double[] pnl = differences(baseline, variants, Observation::pnl);
        double[] markout = IntStream.range(0, baseline.size())
                .filter(i -> baseline.get(i).markout() != null && variants.get(i).markout() != null)
                .mapToDouble(i -> variants.get(i).markout() - baseline.get(i).markout()).toArray();
        int wins = 0;
        int losses = 0;
        double execution = 0;
        double revaluation = 0;
        double fees = 0;
        for (int i = 0; i < pnl.length; i++) {
            if (pnl[i] > EPSILON) wins++;
            if (pnl[i] < -EPSILON) losses++;
            execution += variants.get(i).execution() - baseline.get(i).execution();
            revaluation += variants.get(i).revaluation() - baseline.get(i).revaluation();
            fees += variants.get(i).fees() - baseline.get(i).fees();
        }
        return new Summary(ResearchStatistics.describe(pnl),
                ResearchStatistics.describe(differences(baseline, variants, Observation::drawdown)),
                ResearchStatistics.describe(differences(baseline, variants, Observation::volume)),
                ResearchStatistics.describe(differences(baseline, variants, Observation::peakInventory)),
                ResearchStatistics.describe(markout), execution / pnl.length, revaluation / pnl.length,
                fees / pnl.length, wins, pnl.length - wins - losses, losses);
    }

    private static double[] differences(List<Observation> baseline, List<Observation> variants,
                                        ToDoubleFunction<Observation> measure) {
        return IntStream.range(0, baseline.size())
                .mapToDouble(i -> measure.applyAsDouble(variants.get(i)) - measure.applyAsDouble(baseline.get(i)))
                .toArray();
    }
}

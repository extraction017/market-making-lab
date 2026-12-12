package lab;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.ToDoubleFunction;
import java.util.stream.IntStream;

import static lab.ResearchStatistics.Distribution;
import static lab.ResearchStatistics.Interval;
import static lab.Simulator.Config;

final class Research {
    private static final long BOOTSTRAP_SALT = 0x54f41e29e413a7cdL;
    private static final double EPSILON = 1e-8;

    static final class NoEligibleCell extends IllegalArgumentException {
        NoEligibleCell(double highestVolume) {
            super(String.format(java.util.Locale.ROOT,
                    "No configuration meets the minimum mean filled volume. The highest search mean is %.1f units.",
                    highestVolume));
        }
    }

    enum Parameter {
        SPREAD(1, 12), LATENCY(0, 2000), SKEW(0, 5), FEE(0, 5),
        SIZE(1, 25), POSITION_LIMIT(0, 200), REPRICE(1, 10), MAX_AGE(0, 5000), ADAPTATION(0, 3),
        INVENTORY_RISK(0, 10);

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
                        policy.repriceTicks(), policy.maxQuoteAgeMs(), policy.adaptiveMode(), policy.inventoryRisk()));
                case POSITION_LIMIT -> withPolicy(config, new QuotePolicy(policy.orderSize(), value,
                        policy.repriceTicks(), policy.maxQuoteAgeMs(), policy.adaptiveMode(), policy.inventoryRisk()));
                case REPRICE -> withPolicy(config, new QuotePolicy(policy.orderSize(), policy.positionLimit(),
                        value, policy.maxQuoteAgeMs(), policy.adaptiveMode(), policy.inventoryRisk()));
                case MAX_AGE -> withPolicy(config, new QuotePolicy(policy.orderSize(), policy.positionLimit(),
                        policy.repriceTicks(), value, policy.adaptiveMode(), policy.inventoryRisk()));
                case ADAPTATION -> withPolicy(config, new QuotePolicy(policy.orderSize(), policy.positionLimit(),
                        policy.repriceTicks(), policy.maxQuoteAgeMs(), value, policy.inventoryRisk()));
                case INVENTORY_RISK -> withPolicy(config, new QuotePolicy(policy.orderSize(), policy.positionLimit(),
                        policy.repriceTicks(), policy.maxQuoteAgeMs(), policy.adaptiveMode(), value));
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
                case INVENTORY_RISK -> config.policy().inventoryRisk() == null ? 0 : config.policy().inventoryRisk();
            };
        }
    }

    enum Objective {
        MEAN_PNL, LOWER_TAIL, DRAWDOWN, MEAN_CLOSEOUT, LOWER_TAIL_CLOSEOUT;

        double score(Summary summary) {
            return switch (this) {
                case MEAN_PNL -> summary.pnl().mean();
                case LOWER_TAIL -> summary.pnl().lowerTailMean();
                case DRAWDOWN -> -summary.drawdown().mean();
                case MEAN_CLOSEOUT -> summary.closeoutPnl().mean();
                case LOWER_TAIL_CLOSEOUT -> summary.closeoutPnl().lowerTailMean();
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
                  Config template, Axis x, Axis y, Objective objective, MarketProgram market, int minMeanVolume) {
        Design(Tape.Scenario scenario, long firstSeed, int searchCount, int holdoutCount, Config baseline,
               Config template, Axis x, Axis y, Objective objective) {
            this(scenario, firstSeed, searchCount, holdoutCount, baseline, template, x, y, objective, null, 0);
        }

        Design {
            if (firstSeed < 0 || firstSeed > 999_999_999L - searchCount - holdoutCount + 1 ||
                    searchCount < 8 || searchCount > 80 || holdoutCount < 8 || holdoutCount > 80) {
                throw new IllegalArgumentException("Choose 8 to 80 seeds per split within the supported seed range");
            }
            if (x.parameter() == y.parameter() || x.values().size() * y.values().size() > 96) {
                throw new IllegalArgumentException("Choose two distinct axes with at most 96 configurations");
            }
            if (minMeanVolume < 0 || minMeanVolume > 25 * MarketProgram.MAX_STEPS) {
                throw new IllegalArgumentException("Minimum mean filled volume must be between 0 and 12,000 units");
            }
        }

        long firstHoldoutSeed() {
            return firstSeed + searchCount;
        }
    }

    record Observation(long seed, double pnl, double drawdown, int volume, int peakInventory, Double markout,
                       double execution, double revaluation, double fees, double closeoutPnl, int residualUnits) {
        static Observation from(long seed, Simulator.Run run) {
            var metrics = run.metrics();
            return new Observation(seed, metrics.pnl(), metrics.maxDrawdown(), metrics.volume(),
                    metrics.peakInventory(), metrics.markout(), metrics.executionEdge(),
                    metrics.inventoryRevaluation(), metrics.fees(), run.closeout().pnl(), run.closeout().residualUnits());
        }
    }

    record Summary(Distribution pnl, Distribution drawdown, Distribution volume, Distribution peakInventory,
                   Distribution markout, double meanExecution, double meanRevaluation, double meanFees,
                   int wins, int ties, int losses, Distribution closeoutPnl, Distribution residualUnits) {}

    record Cell(int x, int y, Config config, Summary search, List<Observation> variants, double meanVolume,
                boolean eligible) {}
    record Holdout(long firstSeed, List<Observation> baselines, List<Observation> variants,
                   Summary summary, Interval meanPnlInterval, Interval meanCloseoutInterval, double meanVolume) {}
    record Result(Design design, List<Integer> xValues, List<Integer> yValues,
                  List<Observation> searchBaselines, List<Cell> cells, Cell selected, Holdout holdout,
                  List<ResearchFrontier.Point> frontier, List<ResearchFrontier.Point> closeoutFrontier) {}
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
                double meanVolume = meanVolume(variants);
                cells.add(new Cell(x, y, config, summarize(baselines, variants), variants, meanVolume,
                        meanVolume >= design.minMeanVolume()));
            }
        }
        // Comparators operate only on the search split. Ties prefer less drawdown, then lower axis values.
        var rank = Comparator.<Cell>comparingDouble(cell -> design.objective().score(cell.search())).reversed()
                .thenComparingDouble(cell -> cell.search().drawdown().mean())
                .thenComparingInt(Cell::x).thenComparingInt(Cell::y);
        var selected = cells.stream().filter(Cell::eligible).min(rank).orElseThrow(() ->
                new NoEligibleCell(cells.stream().mapToDouble(Cell::meanVolume).max().orElseThrow()));

        var holdoutSamples = sample(design, design.firstHoldoutSeed(), design.holdoutCount());
        var holdoutBaselines = holdoutSamples.stream().map(Sample::baseline).toList();
        var holdoutVariants = evaluate(design, holdoutSamples, selected.config());
        double[] deltas = differences(holdoutBaselines, holdoutVariants, Observation::pnl);
        long bootstrapSeed = design.firstHoldoutSeed() ^ BOOTSTRAP_SALT;
        var holdout = new Holdout(design.firstHoldoutSeed(), holdoutBaselines, holdoutVariants,
                summarize(holdoutBaselines, holdoutVariants), ResearchStatistics.bootstrapMean(deltas, bootstrapSeed),
                ResearchStatistics.bootstrapMean(differences(holdoutBaselines, holdoutVariants, Observation::closeoutPnl),
                        bootstrapSeed), meanVolume(holdoutVariants));
        return new Result(design, xValues, yValues, baselines, List.copyOf(cells), selected, holdout,
                ResearchFrontier.build(cells, Observation::pnl), ResearchFrontier.build(cells, Observation::closeoutPnl));
    }

    private static List<Sample> sample(Design design, long firstSeed, int count) {
        var samples = new ArrayList<Sample>(count);
        for (long seed = firstSeed; seed < firstSeed + count; seed++) {
            var tape = Tape.generate(design.scenario(), seed, design.market());
            samples.add(new Sample(seed, tape,
                    Observation.from(seed, Simulator.evaluate(tape, design.baseline()))));
        }
        return List.copyOf(samples);
    }

    private static List<Observation> evaluate(Design design, List<Sample> samples, Config config) {
        return samples.stream().map(sample -> config.equals(design.baseline()) ? sample.baseline()
                : Observation.from(sample.seed(), Simulator.evaluate(sample.tape(), config))).toList();
    }

    private static double meanVolume(List<Observation> observations) {
        return observations.stream().mapToInt(Observation::volume).average().orElseThrow();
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
                fees / pnl.length, wins, pnl.length - wins - losses, losses,
                ResearchStatistics.describe(differences(baseline, variants, Observation::closeoutPnl)),
                ResearchStatistics.describe(differences(baseline, variants, Observation::residualUnits)));
    }

    private static double[] differences(List<Observation> baseline, List<Observation> variants,
                                        ToDoubleFunction<Observation> measure) {
        return IntStream.range(0, baseline.size())
                .mapToDouble(i -> measure.applyAsDouble(variants.get(i)) - measure.applyAsDouble(baseline.get(i)))
                .toArray();
    }
}

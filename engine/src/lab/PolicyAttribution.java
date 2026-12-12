package lab;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.ToDoubleFunction;
import java.util.stream.IntStream;

import static lab.Research.Observation;
import static lab.Research.Parameter;
import static lab.ResearchStatistics.Distribution;
import static lab.ResearchStatistics.Interval;
import static lab.Simulator.Config;

final class PolicyAttribution {
    private static final long BOOTSTRAP_SALT = 0xa2c7d1538b41696fL;

    enum Metric {
        PNL(Observation::pnl), DRAWDOWN(Observation::drawdown),
        VOLUME(Observation::volume), PEAK_INVENTORY(Observation::peakInventory), CLOSEOUT_PNL(Observation::closeoutPnl);

        final ToDoubleFunction<Observation> value;

        Metric(ToDoubleFunction<Observation> value) {
            this.value = value;
        }
    }

    record Design(Tape.Scenario scenario, MarketProgram market, long firstSeed, int count,
                  Config baseline, Config variant) {
        Design {
            if (count < 8 || count > 24 || firstSeed < 0 || firstSeed > 999_999_999L - count + 1) {
                throw new IllegalArgumentException("Invalid attribution seed range");
            }
        }
    }

    record Change(Parameter parameter, int baseline, int variant) {}
    record Coalition(int mask, Config config, List<Observation> observations) {}
    record Contribution(Metric metric, Distribution shapley, Interval interval, double first, double last,
                        List<Double> values) {}
    record Factor(Change change, List<Contribution> contributions) {}
    record Interaction(Parameter first, Parameter second, Metric metric, double mean) {}
    record Total(Metric metric, Distribution difference, double reconstructionError) {}
    record Report(Design design, List<Factor> factors, List<Coalition> coalitions,
                  List<Total> totals, List<Interaction> interactions) {}

    private PolicyAttribution() {}

    static Report run(Design design) {
        List<Change> changes = Arrays.stream(Parameter.values())
                .filter(key -> key.value(design.baseline()) != key.value(design.variant()))
                .map(key -> new Change(key, key.value(design.baseline()), key.value(design.variant())))
                .toList();
        int count = 1 << changes.size();
        var tapes = IntStream.range(0, design.count())
                .mapToObj(index -> Tape.generate(design.scenario(), design.firstSeed() + index, design.market()))
                .toList();
        var coalitions = new ArrayList<Coalition>(count);
        for (int mask = 0; mask < count; mask++) {
            Config config = coalitionConfig(design.baseline(), mask, changes);
            List<Observation> observations = IntStream.range(0, design.count())
                    .mapToObj(index -> Observation.from(design.firstSeed() + index,
                            Simulator.evaluate(tapes.get(index), config))).toList();
            coalitions.add(new Coalition(mask, config, observations));
        }
        return summarize(design, changes, List.copyOf(coalitions));
    }

    private static Config coalitionConfig(Config baseline, int mask, List<Change> changes) {
        Config config = baseline;
        for (int index = 0; index < changes.size(); index++) {
            if ((mask & (1 << index)) != 0) {
                Change change = changes.get(index);
                config = change.parameter().apply(config, change.variant());
            }
        }
        return config;
    }

    private static Report summarize(Design design, List<Change> changes, List<Coalition> coalitions) {
        var factors = new ArrayList<Factor>();
        var interactions = new ArrayList<Interaction>();
        var totals = new ArrayList<Total>();
        var contributions = new ArrayList<List<Contribution>>();
        for (Change ignored : changes) contributions.add(new ArrayList<>());
        for (Metric metric : Metric.values()) {
            double[][] values = new double[coalitions.size()][design.count()];
            for (Coalition coalition : coalitions) {
                for (int i = 0; i < design.count(); i++) {
                    values[coalition.mask()][i] = metric.value.applyAsDouble(coalition.observations().get(i));
                }
            }
            int full = values.length - 1;
            double[] composed = new double[design.count()];
            for (int i = 0; i < changes.size(); i++) {
                double[] allocated = shapley(values, changes.size(), i);
                int bit = 1 << i;
                var interval = ResearchStatistics.bootstrapMean(allocated, design.firstSeed() ^ BOOTSTRAP_SALT);
                contributions.get(i).add(new Contribution(metric, ResearchStatistics.describe(allocated), interval,
                        meanDifference(values[0], values[bit]), meanDifference(values[full ^ bit], values[full]),
                        Arrays.stream(allocated).boxed().toList()));
                for (int seed = 0; seed < allocated.length; seed++) composed[seed] += allocated[seed];
                for (int j = i + 1; j < changes.size(); j++) {
                    int other = 1 << j;
                    double nonAdditivity = meanDifference(values[bit], values[bit | other])
                            - meanDifference(values[0], values[other]);
                    interactions.add(new Interaction(changes.get(i).parameter(), changes.get(j).parameter(), metric, nonAdditivity));
                }
            }
            double[] total = new double[design.count()];
            double error = 0;
            for (int seed = 0; seed < total.length; seed++) {
                total[seed] = values[full][seed] - values[0][seed];
                error = Math.max(error, Math.abs(total[seed] - composed[seed]));
            }
            totals.add(new Total(metric, ResearchStatistics.describe(total), error));
        }
        for (int i = 0; i < changes.size(); i++) factors.add(new Factor(changes.get(i), List.copyOf(contributions.get(i))));
        return new Report(design, List.copyOf(factors), coalitions, List.copyOf(totals), List.copyOf(interactions));
    }

    static double[] shapley(double[][] values, int factors, int factor) {
        double[] contribution = new double[values[0].length];
        int bit = 1 << factor;
        for (int subset = 0; subset < values.length; subset++) {
            if ((subset & bit) != 0) continue;
            // A given predecessor set occurs in 1 / (n × C(n-1, |set|)) of all orderings.
            double weight = 1.0 / (factors * choose(factors - 1, Integer.bitCount(subset)));
            double[] preceding = values[subset];
            double[] withFactor = values[subset | bit];
            for (int i = 0; i < contribution.length; i++) {
                contribution[i] += weight * (withFactor[i] - preceding[i]);
            }
        }
        return contribution;
    }

    private static int choose(int n, int k) {
        int count = 1;
        for (int i = 1; i <= k; i++) count = count * (n - i + 1) / i;
        return count;
    }

    private static double meanDifference(double[] baseline, double[] variant) {
        double sum = 0;
        for (int i = 0; i < baseline.length; i++) sum += variant[i] - baseline[i];
        return sum / baseline.length;
    }
}

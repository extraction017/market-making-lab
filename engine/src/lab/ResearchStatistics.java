package lab;

import java.util.Arrays;
import java.util.SplittableRandom;

final class ResearchStatistics {
    static final int BOOTSTRAP_SAMPLES = 2_000;

    record Interval(double low, double high) {}

    record Distribution(int count, double mean, double standardDeviation, double min, double p10,
                        double median, double p90, double max, double lowerTailMean) {}

    private ResearchStatistics() {}

    static Distribution describe(double[] observations) {
        if (observations.length == 0) {
            return null;
        }
        double[] sorted = observations.clone();
        Arrays.sort(sorted);
        double mean = Arrays.stream(sorted).average().orElseThrow();
        double squaredError = 0;
        for (double value : sorted) {
            squaredError += (value - mean) * (value - mean);
        }
        int tailCount = Math.max(1, (int) Math.ceil(sorted.length * .1));
        double lowerTail = Arrays.stream(sorted, 0, tailCount).average().orElseThrow();
        double deviation = sorted.length == 1 ? 0 : Math.sqrt(squaredError / (sorted.length - 1));
        return new Distribution(sorted.length, mean, deviation, sorted[0], quantile(sorted, .1),
                quantile(sorted, .5), quantile(sorted, .9), sorted[sorted.length - 1], lowerTail);
    }

    static Interval bootstrapMean(double[] pairedDifferences, long seed) {
        if (pairedDifferences.length == 0) {
            throw new IllegalArgumentException("Bootstrap requires observations");
        }
        var random = new SplittableRandom(seed);
        double[] estimates = new double[BOOTSTRAP_SAMPLES];
        for (int i = 0; i < estimates.length; i++) {
            double total = 0;
            for (int j = 0; j < pairedDifferences.length; j++) {
                total += pairedDifferences[random.nextInt(pairedDifferences.length)];
            }
            estimates[i] = total / pairedDifferences.length;
        }
        Arrays.sort(estimates);
        return new Interval(quantile(estimates, .025), quantile(estimates, .975));
    }

    private static double quantile(double[] sorted, double probability) {
        double position = probability * (sorted.length - 1);
        int lower = (int) Math.floor(position);
        int upper = (int) Math.ceil(position);
        return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
    }
}

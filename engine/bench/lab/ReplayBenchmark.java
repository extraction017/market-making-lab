package lab;

import java.util.Arrays;

public final class ReplayBenchmark {
    private static final Simulator.Config TIGHT = new Simulator.Config(2, 0, 0, 0);
    private static final Simulator.Config WIDE = new Simulator.Config(5, 0, 0, 0);
    private static volatile double checksum;

    public static void main(String[] args) {
        int runs = args.length == 0 ? 500 : Integer.parseInt(args[0]);
        if (runs < 10 || runs > 10_000) {
            throw new IllegalArgumentException("Use between 10 and 10,000 measured replay pairs");
        }

        for (int i = 0; i < 250; i++) {
            replay(i);
        }

        long[] times = new long[runs];
        for (int i = 0; i < runs; i++) {
            long start = System.nanoTime();
            replay(i);
            times[i] = System.nanoTime() - start;
        }

        long elapsed = Arrays.stream(times).sum();
        Arrays.sort(times);
        double frames = (double) runs * Tape.LENGTH * 2;
        System.out.printf("Java %s | %,d replay pairs | %,d captured frames%n",
                Runtime.version(), runs, (long) frames);
        System.out.printf("p50 %.2f ms/pair | p95 %.2f ms/pair | %.0f frames/s | checksum %.2f%n",
                percentile(times, .5) / 1e6, percentile(times, .95) / 1e6, frames * 1e9 / elapsed, checksum);
    }

    private static void replay(int seed) {
        var comparison = Simulator.compare(Tape.Scenario.ADVERSE, seed, TIGHT, WIDE);
        checksum += comparison.baseline().metrics().pnl() + comparison.variant().metrics().pnl();
    }

    private static long percentile(long[] sorted, double fraction) {
        return sorted[(int) Math.ceil(fraction * sorted.length) - 1];
    }
}

package lab;

import java.util.LinkedHashMap;

/** Finite-horizon Guéant–Lehalle–Fernandez-Tapia policy on a symmetric unit inventory grid. */
final class InventoryControl {
    private static final double VARIANCE_PER_SECOND = 4;
    private static final double ARRIVAL_RATE_PER_SIDE = 2;
    private static final int SUBSTEPS = 4;
    private static final int CACHE_SIZE = 12;

    record Reading(int remainingMs, int positionLimit, Double bidDistance, Double askDistance) {}
    private record Grid(int halfSpread, int risk, int limit, int steps) {}

    private static final LinkedHashMap<Grid, InventoryControl> CACHE = new LinkedHashMap<>(16, .75f, true);

    private final Grid grid;
    // Each edge represents (log(v_q) - log(v_{q+1})) / k. Asks use the preceding edge with opposite sign.
    private final double[][] edges;

    static InventoryControl prepare(Simulator.Config config, int steps) {
        var policy = config.policy();
        if (policy.inventoryRisk() == null) return null;
        var grid = new Grid(config.halfSpread(), policy.inventoryRisk(), policy.effectiveLimit(), steps);
        synchronized (CACHE) {
            var cached = CACHE.get(grid);
            if (cached != null) return cached;
        }
        var solved = new InventoryControl(grid);
        synchronized (CACHE) {
            var cached = CACHE.putIfAbsent(grid, solved);
            if (CACHE.size() > CACHE_SIZE) CACHE.pollFirstEntry();
            return cached == null ? solved : cached;
        }
    }

    Reading read(int dueTick, int inventory) {
        int remaining = Math.max(0, grid.steps() - 1 - dueTick);
        var row = edges[remaining];
        int i = inventory + grid.limit();
        Double bid = i == row.length ? null : grid.halfSpread() + row[i];
        Double ask = i == 0 ? null : grid.halfSpread() - row[i - 1];
        return new Reading(remaining * Tape.TICK_MS, grid.limit(), bid, ask);
    }

    private InventoryControl(Grid grid) {
        this.grid = grid;
        int width = 2 * grid.limit() + 1;
        edges = new double[grid.steps()][width - 1];
        double gamma = .01 * grid.risk();
        // Invert log(1 + gamma / k) / gamma so the existing half-spread remains the liquidity premium.
        double k = gamma / StrictMath.expm1(gamma * grid.halfSpread());
        double alpha = .5 * k * gamma * VARIANCE_PER_SECOND;
        double eta = ARRIVAL_RATE_PER_SIDE * StrictMath.exp(-(gamma + k) * grid.halfSpread());
        double dt = Tape.TICK_MS / (1000.0 * SUBSTEPS);
        double off = dt * eta;
        double logOff = StrictMath.log(off);
        var logPivot = new double[width];
        var logUpperFactor = new double[width];
        var logValue = new double[width];
        double upper = 0;
        for (int i = 0; i < width; i++) {
            int q = i - grid.limit();
            // Factor I + dt * M once. It is a strictly diagonally dominant M-matrix.
            double pivot = 1 + dt * alpha * q * q - off * upper;
            upper = off / pivot;
            logPivot[i] = StrictMath.log(pivot);
            logUpperFactor[i] = logOff - logPivot[i];
            logValue[i] = -k * (.25 * grid.risk() / grid.limit()) * q * q;
        }

        for (int remaining = 0; remaining < edges.length; remaining++) {
            if (remaining > 0) {
                for (int substep = 0; substep < SUBSTEPS; substep++) {
                    // Thomas substitution in log space keeps even the extreme inventory states positive.
                    logValue[0] -= logPivot[0];
                    for (int i = 1; i < width; i++) {
                        logValue[i] = logSum(logValue[i], logOff + logValue[i - 1]) - logPivot[i];
                    }
                    for (int i = width - 2; i >= 0; i--) {
                        logValue[i] = logSum(logValue[i], logUpperFactor[i] + logValue[i + 1]);
                    }
                    double center = logValue[grid.limit()];
                    for (int i = 0; i < width; i++) logValue[i] -= center;
                }
            }
            for (int i = 0; i < width - 1; i++) {
                edges[remaining][i] = (logValue[i] - logValue[i + 1]) / k;
            }
        }
    }

    private static double logSum(double a, double b) {
        return Math.max(a, b) + StrictMath.log1p(StrictMath.exp(-Math.abs(a - b)));
    }
}

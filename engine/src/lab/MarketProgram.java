package lab;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.SplittableRandom;

import static lab.Book.Side;

record MarketProgram(List<Phase> phases) {
    static final int MAX_STEPS = 480;
    static final int MAX_PHASES = 6;

    enum Kind { CALM, BUY_PRESSURE, SELL_PRESSURE, THIN_BOOK, RECOVERY }

    record Phase(Kind kind, int steps, int drift, int volatility, int buyShare, int maxOrder,
                 int maxReach, int depth, int inside, int refreshSteps, int informedShare) {
        Phase {
            if (steps < 8 || steps > 200 || drift < -12 || drift > 12 || volatility < 0 || volatility > 12
                    || buyShare < 0 || buyShare > 100 || maxOrder < 1 || maxOrder > 40
                    || maxReach < 1 || maxReach > 30 || depth < 1 || depth > 40 || inside < 1 || inside > 15
                    || refreshSteps < 1 || refreshSteps > 24 || informedShare < 0 || informedShare > 100) {
                throw new IllegalArgumentException("Invalid regime parameters");
            }
        }

        static Phase parse(String raw) {
            String[] parts = raw.split(":", -1);
            if (parts.length != 11) throw new IllegalArgumentException("Incomplete regime");
            int[] n = Arrays.stream(parts, 1, parts.length).mapToInt(Integer::parseInt).toArray();
            return new Phase(Kind.valueOf(parts[0]), n[0], n[1], n[2], n[3], n[4],
                    n[5], n[6], n[7], n[8], n[9]);
        }

        Phase liquidity(int newDepth, int newInside, int newRefresh) {
            return new Phase(kind, steps, drift, volatility, buyShare, maxOrder, maxReach,
                    newDepth, newInside, newRefresh, informedShare);
        }

        Phase prices(int newDrift, int newVolatility) {
            return new Phase(kind, steps, newDrift, newVolatility, buyShare, maxOrder,
                    maxReach, depth, inside, refreshSteps, informedShare);
        }

        Phase flow(int newBuyShare, int newMaxOrder, int newMaxReach, int newInformedShare) {
            return new Phase(kind, steps, drift, volatility, newBuyShare, newMaxOrder,
                    newMaxReach, depth, inside, refreshSteps, newInformedShare);
        }
    }

    MarketProgram {
        phases = List.copyOf(phases);
        if (phases.isEmpty() || phases.size() > MAX_PHASES || phases.stream().mapToInt(Phase::steps).sum() > MAX_STEPS) {
            throw new IllegalArgumentException("A tape requires one to six phases and at most 480 steps");
        }
    }

    static MarketProgram parse(String raw) {
        if (raw == null) return standard();
        if (raw.length() > 600) throw new IllegalArgumentException("Market program is too long");
        return new MarketProgram(Arrays.stream(raw.split(";", -1)).map(Phase::parse).toList());
    }

    static MarketProgram standard() {
        return new MarketProgram(List.of(
                new Phase(Kind.CALM, 48, 0, 1, 50, 7, 5, 6, 3, 5, 0),
                new Phase(Kind.BUY_PRESSURE, 36, 5, 1, 73, 10, 7, 4, 4, 6, 34),
                new Phase(Kind.THIN_BOOK, 32, -4, 3, 31, 12, 9, 2, 6, 9, 35),
                new Phase(Kind.RECOVERY, 44, -1, 1, 48, 7, 5, 7, 3, 5, 5)
        ));
    }

    // Independent streams preserve the random draws of unaffected variables under stress.
    List<Tape.Frame> generate(long seed) {
        var root = new SplittableRandom(seed);
        var priceRandom = root.split();
        var sideRandom = root.split();
        var sizeRandom = root.split();
        var reachRandom = root.split();
        var depthRandom = root.split();
        var informedRandom = root.split();
        var tape = new ArrayList<Tape.Frame>();
        int reference = Tape.START_PRICE;
        int tick = 0;
        for (int regime = 0; regime < phases.size(); regime++) {
            Phase phase = phases.get(regime);
            for (int step = 0; step < phase.steps(); step++) {
                int noise = draw(priceRandom, 2 * phase.volatility() + 1) - phase.volatility();
                if (tick > 0) reference += noise + (step % 4 == 3 ? phase.drift() : 0);
                boolean sampledBuy = draw(sideRandom, 100) < phase.buyShare();
                boolean informed = draw(informedRandom, 100) < phase.informedShare() && phase.drift() != 0;
                boolean buy = informed ? phase.drift() > 0 : sampledBuy;
                int size = draw(sizeRandom, phase.maxOrder() + 1);
                int reach = 1 + draw(reachRandom, phase.maxReach());
                int depth = Math.max(1, phase.depth() + draw(depthRandom, 3) - 1);
                var liquidity = new Tape.Liquidity(depth, phase.inside(), phase.inside() + 3,
                        phase.inside() + 6, step % phase.refreshSteps() == 0);
                tape.add(new Tape.Frame(tick++, reference, buy ? Side.BUY : Side.SELL,
                        reach, size, informed, liquidity, regime));
            }
        }
        return List.copyOf(tape);
    }

    private static int draw(SplittableRandom stream, int outcomes) {
        return (int) (stream.nextDouble() * outcomes);
    }
}

package lab;

import java.util.ArrayList;
import java.util.List;
import java.util.SplittableRandom;

import static lab.Book.Side;

final class Tape {
    static final int TICK_MS = 250;
    static final int LENGTH = 160;
    static final int START_PRICE = 10_000;

    enum Scenario {
        ADVERSE, QUEUE, INVENTORY, LATENCY, REGIME
    }

    record Liquidity(int depth, int inside, int middle, int outside, boolean refresh) {}
    record Frame(int tick, int reference, Side aggressor, int reach, int size, boolean informed,
                 Liquidity liquidity, int regime) {}

    private Tape() {}

    static List<Frame> generate(Scenario scenario, long seed) {
        return generate(scenario, seed, null);
    }

    static List<Frame> generate(Scenario scenario, long seed, MarketProgram market) {
        if (scenario == Scenario.REGIME) {
            return (market == null ? MarketProgram.standard() : market).generate(seed);
        }
        var random = new SplittableRandom(seed);
        List<Frame> tape = new ArrayList<>(LENGTH);
        int mid = START_PRICE;
        int impulse = 1;
        int previous = 0;

        for (int tick = 0; tick < LENGTH; tick++) {
            int phase = tick % 20;
            if (phase == 0) {
                impulse = random.nextBoolean() ? 1 : -1;
            }
            Side side = random.nextBoolean() ? Side.BUY : Side.SELL;
            int reach = random.nextInt(1, 7);
            int size = random.nextInt(0, 9);
            int depth = random.nextInt(3, 7);
            boolean informed = false;

            switch (scenario) {
                case ADVERSE, LATENCY -> {
                    // Informed flow precedes the public move by two ticks.
                    informed = phase >= 8 && phase <= 10;
                    if (informed) {
                        side = impulse > 0 ? Side.BUY : Side.SELL;
                        reach = scenario == Scenario.LATENCY ? 4 : 2;
                        size = 11;
                    }
                    if (phase == 10 || phase == 12) {
                        mid += impulse * (phase == 10 ? 10 : 4);
                    }
                    if (phase < 8 && tick % 4 == 0) {
                        size = 0;
                    }
                }
                case QUEUE -> {
                    side = phase < 10 ? Side.SELL : Side.BUY;
                    reach = 2;
                    size = phase % 3 == 2 ? 3 : 0;
                    depth = 8;
                }
                case INVENTORY -> {
                    if (tick > 0 && tick % 4 == 0) {
                        mid -= random.nextInt(1, 4);
                    }
                    if (phase < 14) {
                        side = Side.SELL;
                        reach = 3;
                        size += 3;
                    }
                }
                case REGIME -> throw new IllegalStateException("Regime tape requires a market program");
            }
            int inside = scenario == Scenario.QUEUE ? 2 : 5;
            boolean refresh = mid != previous || (scenario != Scenario.QUEUE && tick % 5 == 0);
            tape.add(new Frame(tick, mid, side, reach, size, informed, new Liquidity(depth, inside, 8, 11, refresh), -1));
            previous = mid;
        }
        return List.copyOf(tape);
    }
}

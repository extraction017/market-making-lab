package lab;

import java.util.List;

record ReplayExample(long seed, int tickMs, int markoutMs, List<Integer> references,
                     Simulator.Fill fill, int variantUnits) {
    private static final long SEED = 42;
    private static final int EVENT = 8;

    // Load once, on the first overview request.
    private static final ReplayExample INSTANCE = build();

    static ReplayExample load() {
        return INSTANCE;
    }

    private static ReplayExample build() {
        var comparison = Simulator.compare(Tape.Scenario.ADVERSE, SEED,
                new Simulator.Config(2, 0, 0, 0), new Simulator.Config(5, 0, 0, 0));
        var fill = comparison.baseline().fills().stream().filter(item -> item.tick() == EVENT).findFirst().orElseThrow();
        int last = EVENT + Simulator.MARKOUT_TICKS;
        var references = comparison.baseline().points().subList(0, last + 1).stream()
                .map(Simulator.Point::reference).toList();
        return new ReplayExample(SEED, comparison.tickMs(), comparison.markoutMs(), references, fill,
                comparison.variant().points().get(EVENT).sweep().makerFilled());
    }
}

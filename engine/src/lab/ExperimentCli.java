package lab;

import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class ExperimentCli {
    private static final Set<String> COMMON = Set.of("scenario", "seed", "market");
    private static final Set<String> QUOTE = Set.of("Spread", "Latency", "Skew", "Fee", "Size",
            "PositionLimit", "Reprice", "MaxAge", "Adaptation", "InventoryRisk");
    private static final Map<String, Set<String>> COMMANDS = Map.of(
            "compare", Set.of("expect-tape", "expect-baseline", "expect-variant"),
            "batch", Set.of("count"),
            "research", Set.of("searchCount", "holdoutCount", "objective", "minMeanVolume", "x", "xStart", "xEnd", "xStep",
                    "y", "yStart", "yEnd", "yStep"),
            "market", Set.of(),
            "stress", Set.of("count"),
            "attribution", Set.of("count"),
            "event-study", Set.of("count", "trigger", "threshold", "lookback", "horizon", "signed"));

    private ExperimentCli() {}

    public static void main(String[] args) {
        var output = new PrintWriter(System.out, true, StandardCharsets.UTF_8);
        var errors = new PrintWriter(System.err, true, StandardCharsets.UTF_8);
        int status = run(args, output, errors);
        output.flush();
        errors.flush();
        if (status != 0) System.exit(status);
    }

    static int run(String[] args, PrintWriter output, PrintWriter errors) {
        if (args.length == 0 || args[0].equals("--help")) {
            usage(output);
            return 0;
        }
        String command = args[0];
        try {
            Map<String, String> parameters = options(command, args);
            String format = parameters.getOrDefault("format", "json");
            if (!Set.of("json", "csv", "summary").contains(format)) {
                throw new IllegalArgumentException("Use json, csv, or summary for --format");
            }
            Object result = SimulationRequests.evaluate(command, parameters);
            if (result instanceof Simulator.Comparison comparison && !verify(parameters, comparison.manifest(), errors)) {
                return 3;
            }
            switch (format) {
                case "csv" -> new CsvReport(output).write(result);
                case "summary" -> summarize(output, result);
                default -> output.println(Json.encode(result));
            }
            return 0;
        } catch (IllegalArgumentException ex) {
            errors.println(ex.getMessage());
            return 2;
        }
    }

    private static Map<String, String> options(String command, String[] arguments) {
        if (!COMMANDS.containsKey(command)) throw new IllegalArgumentException("Unknown command " + command);
        var options = new HashMap<String, String>();
        for (int i = 1; i < arguments.length; i++) {
            String arg = arguments[i];
            int equals = arg.indexOf('=');
            if (!arg.startsWith("--") || equals <= 2 || equals + 1 == arg.length()) {
                throw new IllegalArgumentException("Use --name=value for options");
            }
            String key = arg.substring(2, equals);
            if (!supported(command, key)) throw new IllegalArgumentException("Unknown option --" + key);
            String value = arg.substring(equals + 1);
            if (options.putIfAbsent(key, value) != null) {
                throw new IllegalArgumentException("Duplicate option --" + key);
            }
        }
        return options;
    }

    private static boolean supported(String command, String key) {
        if (key.equals("format") || COMMON.contains(key) || COMMANDS.get(command).contains(key)) return true;
        return !command.equals("market") && key.length() > 1 && (key.charAt(0) == 'a' || key.charAt(0) == 'b')
                && QUOTE.contains(key.substring(1));
    }

    private static boolean verify(Map<String, String> parameters, ReplayManifest manifest, PrintWriter err) {
        boolean tape = match(parameters, "expect-tape", manifest.tapeSha256(), err);
        boolean baseline = match(parameters, "expect-baseline", manifest.baselineSha256(), err);
        boolean variant = match(parameters, "expect-variant", manifest.variantSha256(), err);
        return tape && baseline && variant;
    }

    private static boolean match(Map<String, String> parameters, String option, String actual, PrintWriter err) {
        String expected = parameters.get(option);
        if (expected == null) return true;
        if (!expected.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("Expected SHA-256 hex for --" + option);
        if (actual.equals(expected)) return true;
        err.printf("%s mismatch%nExpected %s%nActual   %s%n", option, expected, actual);
        return false;
    }

    private static void summarize(PrintWriter output, Object result) {
        switch (result) {
            case Simulator.Comparison comparison -> summarizeComparison(output, comparison);
            case Simulator.Batch batch -> output.printf(Locale.ROOT,
                    "%d seed pairs · mean difference %.2f · Variant wins %d%n",
                    batch.seeds().size(), batch.meanDelta(), batch.variantWins());
            case Research.Result research -> {
                double mean = research.holdout().summary().pnl().mean();
                var interval = research.holdout().meanPnlInterval();
                output.printf(Locale.ROOT, "%d search cells · winner (%d, %d) · holdout %.2f [%.2f, %.2f]%n",
                        research.cells().size(), research.selected().x(), research.selected().y(), mean, interval.low(), interval.high());
                var closeout = research.holdout().meanCloseoutInterval();
                output.printf(Locale.ROOT, "Holdout after visible closeout · paired P&L %+.2f [%.2f, %.2f] · residual units %+.2f%n",
                        research.holdout().summary().closeoutPnl().mean(), closeout.low(), closeout.high(),
                        research.holdout().summary().residualUnits().mean());
                if (research.design().minMeanVolume() > 0) output.printf(Locale.ROOT,
                        "Mean variant volume · search %.2f (minimum %d) · holdout %.2f%n", research.selected().meanVolume(),
                        research.design().minMeanVolume(), research.holdout().meanVolume());
            }
            case MarketPreview.Preview preview -> output.printf(Locale.ROOT, "Seed %d · %d phases · %d events%n",
                    preview.seed(), preview.segments().size(), preview.frames().size());
            case MarketStress.Result stress -> {
                for (var item : stress.cases()) output.printf(Locale.ROOT, "%-24s mean paired P&L %+.2f%n",
                        item.shock(), item.paired().pnl().mean());
            }
            case PolicyAttribution.Report attribution -> {
                output.printf(Locale.ROOT, "%d quote-rule combinations on %d paired seeds%n",
                        attribution.coalitions().size(), attribution.design().count());
                for (var factor : attribution.factors()) output.printf(Locale.ROOT, "%-24s mean P&L effect %+.2f%n",
                        factor.change().parameter(), factor.contributions().getFirst().shapley().mean());
            }
            case EventStudy.Report events -> output.printf(Locale.ROOT,
                    "%s · %d valid event windows from %d seeds · %d excluded overlaps%n",
                    events.design().trigger(), events.used(), events.paths().size(), events.overlapped());
            default -> throw new IllegalArgumentException("Summary is unavailable for this command");
        }
    }

    private static void summarizeComparison(PrintWriter output, Simulator.Comparison comparison) {
        output.printf(Locale.ROOT, "%s · seed %d · %d events · Variant − Baseline P&L %+.2f%n",
                comparison.scenario(), comparison.seed(), comparison.baseline().points().size(), comparison.audit().cumulativeGap());
        output.println("Tape SHA-256     " + comparison.manifest().tapeSha256());
        output.println("Baseline SHA-256 " + comparison.manifest().baselineSha256());
        output.println("Variant SHA-256  " + comparison.manifest().variantSha256());
    }

    private static void usage(PrintWriter output) {
        output.println("""
                Market Making Lab reproducible experiments
                Usage: java -cp build/engine lab.ExperimentCli <command> [--name=value]

                Commands: compare, batch, research, market, stress, attribution, event-study
                Common:   --scenario=ADVERSE --seed=42 --format=json|csv|summary
                Compare:  --expect-tape=<sha256> --expect-baseline=<sha256> --expect-variant=<sha256>
                Research: --x=SPREAD --xStart=1 --xEnd=8 --xStep=1 --searchCount=24 --holdoutCount=24
                Events:   --trigger=INFORMED_ORDER --threshold=8 --lookback=4 --horizon=8

                Quote settings use an a or b prefix, for example --aSpread=2 --bLatency=750.
                Inventory control: --bInventoryRisk=5 (0 disables it).
                Closeout objectives: --objective=MEAN_CLOSEOUT or --objective=LOWER_TAIL_CLOSEOUT.
                Search participation: --minMeanVolume=40.""");
    }
}

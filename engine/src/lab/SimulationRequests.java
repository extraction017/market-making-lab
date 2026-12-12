package lab;

import java.util.Map;

final class SimulationRequests {
    private SimulationRequests() {}

    static Object evaluate(String operation, Map<String, String> parameters) {
        return switch (operation) {
            case "compare" -> compare(parameters);
            case "batch" -> batch(parameters);
            case "research" -> research(parameters);
            case "market" -> market(parameters);
            case "stress" -> stress(parameters);
            case "attribution" -> attribution(parameters);
            case "event-study" -> eventStudy(parameters);
            default -> throw new IllegalArgumentException("Unknown experiment command " + operation);
        };
    }

    private static Simulator.Comparison compare(Map<String, String> parameters) {
        var scenario = scenario(parameters);
        return Simulator.compare(scenario, seed(parameters), config(parameters, "a", 2),
                config(parameters, "b", 5), marketFor(scenario, parameters));
    }

    private static Simulator.Batch batch(Map<String, String> parameters) {
        var scenario = scenario(parameters);
        return Simulator.batch(scenario, seed(parameters), number(parameters, "count", 20),
                config(parameters, "a", 2), config(parameters, "b", 5), marketFor(scenario, parameters));
    }

    private static Research.Result research(Map<String, String> parameters) {
        var scenario = scenario(parameters);
        var design = new Research.Design(scenario, seed(parameters), number(parameters, "searchCount", 24),
                number(parameters, "holdoutCount", 24), config(parameters, "a", 2), config(parameters, "b", 5),
                axis(parameters, "x", Research.Parameter.SPREAD, 1, 8, 1),
                axis(parameters, "y", Research.Parameter.LATENCY, 0, 1000, 250),
                Research.Objective.valueOf(parameters.getOrDefault("objective", "MEAN_PNL")), marketFor(scenario, parameters),
                number(parameters, "minMeanVolume", 0));
        return Research.run(design);
    }

    private static MarketPreview.Preview market(Map<String, String> parameters) {
        return MarketPreview.run(MarketProgram.parse(parameters.get("market")), seed(parameters));
    }

    private static MarketStress.Result stress(Map<String, String> parameters) {
        var design = new MarketStress.Design(MarketProgram.parse(parameters.get("market")), seed(parameters),
                number(parameters, "count", 20), config(parameters, "a", 2), config(parameters, "b", 5));
        return MarketStress.run(design);
    }

    private static PolicyAttribution.Report attribution(Map<String, String> parameters) {
        var scenario = scenario(parameters);
        var design = new PolicyAttribution.Design(scenario, marketFor(scenario, parameters), seed(parameters),
                number(parameters, "count", 12), config(parameters, "a", 2), config(parameters, "b", 5));
        return PolicyAttribution.run(design);
    }

    private static EventStudy.Report eventStudy(Map<String, String> parameters) {
        var scenario = scenario(parameters);
        var design = new EventStudy.Design(scenario, marketFor(scenario, parameters), seed(parameters),
                number(parameters, "count", 20), config(parameters, "a", 2), config(parameters, "b", 5),
                EventStudy.Trigger.valueOf(parameters.getOrDefault("trigger", "INFORMED_ORDER")),
                number(parameters, "threshold", 8), number(parameters, "lookback", 4), number(parameters, "horizon", 8),
                bool(parameters, "signed", true));
        return EventStudy.run(design);
    }

    private static Tape.Scenario scenario(Map<String, String> parameters) {
        return Tape.Scenario.valueOf(parameters.getOrDefault("scenario", "ADVERSE"));
    }

    private static MarketProgram marketFor(Tape.Scenario scenario, Map<String, String> parameters) {
        return scenario == Tape.Scenario.REGIME ? MarketProgram.parse(parameters.get("market")) : null;
    }

    private static long seed(Map<String, String> parameters) {
        long seed = Long.parseLong(parameters.getOrDefault("seed", "42"));
        if (seed < 0 || seed > 999_999_999L) throw new IllegalArgumentException("Seed is out of range");
        return seed;
    }

    private static Research.Axis axis(Map<String, String> parameters, String prefix, Research.Parameter parameter,
                                      int start, int end, int step) {
        return new Research.Axis(Research.Parameter.valueOf(parameters.getOrDefault(prefix, parameter.name())),
                number(parameters, prefix + "Start", start), number(parameters, prefix + "End", end),
                number(parameters, prefix + "Step", step));
    }

    private static Simulator.Config config(Map<String, String> parameters, String prefix, int spread) {
        return new Simulator.Config(number(parameters, prefix + "Spread", spread),
                number(parameters, prefix + "Latency", 0), number(parameters, prefix + "Skew", 0),
                number(parameters, prefix + "Fee", 0), new QuotePolicy(number(parameters, prefix + "Size", 4),
                number(parameters, prefix + "PositionLimit", 0), number(parameters, prefix + "Reprice", 1),
                number(parameters, prefix + "MaxAge", 0), number(parameters, prefix + "Adaptation", 0),
                number(parameters, prefix + "InventoryRisk", 0)));
    }

    private static int number(Map<String, String> parameters, String key, int fallback) {
        String value = parameters.get(key);
        return value == null ? fallback : Integer.parseInt(value);
    }

    private static boolean bool(Map<String, String> parameters, String key, boolean fallback) {
        String value = parameters.get(key);
        if (value == null) return fallback;
        if (value.equals("true")) return true;
        if (value.equals("false")) return false;
        throw new IllegalArgumentException("Expected true or false for " + key);
    }
}

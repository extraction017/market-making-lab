package lab;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.Map;

final class ExperimentCliTest {
    private record Output(int status, String text, String error) {}

    static void run() {
        compareMatchesHttpContract();
        fingerprintsControlExitStatus();
        invalidInputsDoNotProduceReports();
    }

    private static void compareMatchesHttpContract() {
        var output = cli("compare", "--seed=42", "--bLatency=750");
        var shared = SimulationRequests.evaluate("compare", Map.of("seed", "42", "bLatency", "750"));
        require(output.status() == 0 && output.text().strip().equals(Json.encode(shared)), "CLI should use the HTTP request model");
        var csv = cli("batch", "--seed=42", "--count=8", "--format=csv");
        require(csv.status() == 0 && csv.text().lines().count() == 9, "CSV should contain one row per seed and a header");
    }

    private static void fingerprintsControlExitStatus() {
        var source = Simulator.compare(Tape.Scenario.ADVERSE, 42,
                new Simulator.Config(2, 0, 0, 0), new Simulator.Config(5, 0, 0, 0));
        require(source.manifest().baselineSha256().equals("5f405e49abe45667666a21919427923c55e7b773b7217cd8d0c6526fee21b556")
                        && source.manifest().variantSha256().equals("6ff46501216bdd16130aa87ef1b02e3308503f052b62ec0fb3e7407d2b8e5e78"),
                "Existing saved replays must keep their fingerprints");
        var same = cli("compare", "--format=summary", "--expect-tape=" + source.manifest().tapeSha256());
        require(same.status() == 0 && same.text().contains(source.manifest().baselineSha256()), "Comparison should verify its tape");
        var changed = cli("compare", "--seed=43", "--expect-tape=" + source.manifest().tapeSha256());
        require(changed.status() == 3 && changed.text().isEmpty() && changed.error().contains("mismatch"), "Hash mismatch must fail");
    }

    private static void invalidInputsDoNotProduceReports() {
        require(cli("research", "--xStep=0").status() == 2, "Invalid grid must fail");
        require(cli("batch", "--seed=42", "--seed=43").status() == 2, "Duplicate arguments must fail");
        require(cli("compare", "--bSpred=5").status() == 2, "Misspelled arguments must fail");
    }

    private static Output cli(String... args) {
        var stdout = new StringWriter();
        var stderr = new StringWriter();
        int status = ExperimentCli.run(args, new PrintWriter(stdout), new PrintWriter(stderr));
        return new Output(status, stdout.toString(), stderr.toString());
    }

    private static void require(boolean passed, String message) {
        if (!passed) throw new AssertionError(message);
    }
}

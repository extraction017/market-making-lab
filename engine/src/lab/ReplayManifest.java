package lab;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

record ReplayManifest(int version, String tapeSha256, String baselineSha256, String variantSha256) {
    static ReplayManifest build(List<Tape.Frame> tape, Simulator.Run baseline, Simulator.Run variant) {
        String baselineHash = fingerprintRun(baseline);
        return new ReplayManifest(1, fingerprint(tape), baselineHash,
                baseline == variant ? baselineHash : fingerprintRun(variant));
    }

    private static String fingerprintRun(Simulator.Run run) {
        var digest = digest();
        update(digest, run.config());
        update(digest, run.metrics());
        for (var point : run.points()) update(digest, point);
        for (var fill : run.fills()) update(digest, fill);
        update(digest, run.diagnostics());
        update(digest, run.terminal());
        return HexFormat.of().formatHex(digest.digest());
    }

    private static String fingerprint(List<Tape.Frame> frames) {
        var digest = digest();
        for (Tape.Frame frame : frames) update(digest, frame);
        return HexFormat.of().formatHex(digest.digest());
    }

    private static MessageDigest digest() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException("Java SHA-256 provider is unavailable", unavailable);
        }
    }

    private static void update(MessageDigest digest, Object value) {
        digest.update(Json.encode(value).getBytes(StandardCharsets.UTF_8));
        digest.update((byte) '\n');
    }
}

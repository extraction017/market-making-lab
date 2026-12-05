package lab;

final class QuoteSignal {
    static final int WINDOW = 8;

    record Reading(int events, int totalUnits, int signedUnits, double meanAbsoluteMove,
                   int centerShift, int extraSpread) {}

    private final int[] sizes = new int[WINDOW];
    private final int[] signed = new int[WINDOW];
    private final int[] moves = new int[WINDOW];
    private int cursor;
    private int count;
    private int volume;
    private int pressure;
    private int movement;

    void observe(Tape.Frame frame, int referenceMove) {
        int size = frame.size();
        int signedSize = size * frame.aggressor().sign;
        int move = Math.abs(referenceMove);
        volume += size - sizes[cursor];
        pressure += signedSize - signed[cursor];
        movement += move - moves[cursor];
        sizes[cursor] = size;
        signed[cursor] = signedSize;
        moves[cursor] = move;
        cursor = (cursor + 1) % WINDOW;
        count = Math.min(WINDOW, count + 1);
    }

    Reading read(int adaptiveMode) {
        double mean = count == 0 ? 0 : (double) movement / count;
        int shift = (adaptiveMode & 2) == 0 || volume == 0 ? 0
                : Integer.signum(pressure) * (int) Math.round(3.0 * Math.abs(pressure) / volume);
        int wider = (adaptiveMode & 1) == 0 ? 0 : Math.min(5, (int) Math.round(mean));
        return new Reading(count, volume, pressure, mean, shift, wider);
    }
}

package lab;

import java.util.ArrayList;
import java.util.List;

import static lab.Book.Side.BUY;

final class MarketPreview {
    record Segment(int index, int start, int end, int openingReference, int closingReference,
                   int low, int high, int incomingUnits, int buyUnits, int informedUnits,
                   int refreshes, double meanAbsoluteMove) {}
    record Preview(long seed, int tickMs, MarketProgram program, List<Tape.Frame> frames, List<Segment> segments) {}

    private MarketPreview() {}

    static Preview run(MarketProgram program, long seed) {
        var frames = program.generate(seed);
        var segments = new ArrayList<Segment>(program.phases().size());
        int start = 0;
        for (int i = 0; i < program.phases().size(); i++) {
            int end = start + program.phases().get(i).steps();
            segments.add(segment(i, start, end, frames));
            start = end;
        }
        return new Preview(seed, Tape.TICK_MS, program, frames, List.copyOf(segments));
    }

    private static Segment segment(int index, int start, int end, List<Tape.Frame> frames) {
        int opening = frames.get(start).reference();
        int closing = frames.get(end - 1).reference();
        int low = opening;
        int high = opening;
        int previous = opening;
        long moves = 0;
        int volume = 0;
        int buys = 0;
        int informed = 0;
        int refreshes = 0;
        for (int tick = start; tick < end; tick++) {
            Tape.Frame frame = frames.get(tick);
            int reference = frame.reference();
            low = Math.min(low, reference);
            high = Math.max(high, reference);
            moves += Math.abs(reference - previous);
            volume += frame.size();
            if (frame.aggressor() == BUY) buys += frame.size();
            if (frame.informed()) informed += frame.size();
            if (frame.liquidity().refresh()) refreshes++;
            previous = reference;
        }
        return new Segment(index, start, end - 1, opening, closing, low, high, volume, buys,
                informed, refreshes, (double) moves / (end - start - 1));
    }
}

package lab;

import java.util.ArrayList;
import java.util.List;
import java.util.TreeMap;

import static lab.Book.Side;
import static lab.Simulator.Fill;
import static lab.Simulator.Point;

final class Diagnostics {
    private static final List<Integer> HORIZONS = List.of(0, 1, 2, 4, 8, 16, 24, 32);

    enum Cohort {
        ALL, INFORMED, ORDINARY, MAKER_BUY, MAKER_SELL;

        boolean includes(Fill fill) {
            return switch (this) {
                case ALL -> true;
                case INFORMED -> fill.informed();
                case ORDINARY -> !fill.informed();
                case MAKER_BUY -> fill.side() == Side.BUY;
                case MAKER_SELL -> fill.side() == Side.SELL;
            };
        }
    }

    record Horizon(int ms, int fills, int volume, int missingVolume, Double mean, Integer median,
                   Integer p10, Double negativeShare) {}
    record MarkoutProfile(Cohort cohort, int volume, List<Horizon> horizons) {}
    record FlowProfile(String kind, int events, int submitted, int traded, int makerVolume,
                       int withinLimit, int makerEvents, int blockedByPriority, int missingQuote) {}
    record RiskProfile(int maxLong, int maxShort, double meanAbsoluteInventory, int drawdownTicks,
                       int drawdownPeakTick, int drawdownTroughTick, double maxDrawdown) {}
    record Report(List<MarkoutProfile> markouts, List<FlowProfile> flows, RiskProfile risk) {}

    private Diagnostics() {}

    static Report analyze(List<Point> points, List<Fill> fills) {
        var profiles = new ArrayList<MarkoutProfile>();
        for (Cohort cohort : Cohort.values()) {
            List<Fill> members = fills.stream().filter(cohort::includes).toList();
            int volume = members.stream().mapToInt(Fill::size).sum();
            var horizons = HORIZONS.stream().map(horizon -> measure(points, members, horizon, volume)).toList();
            profiles.add(new MarkoutProfile(cohort, volume, horizons));
        }
        return new Report(List.copyOf(profiles), List.of(flow(points, false), flow(points, true)), risk(points));
    }

    private static Horizon measure(List<Point> points, List<Fill> fills, int horizon, int fullVolume) {
        var distribution = new TreeMap<Integer, Integer>();
        int volume = 0;
        int count = 0;
        int negativeVolume = 0;
        long total = 0;
        for (Fill fill : fills) {
            int later = fill.tick() + horizon;
            if (later >= points.size()) continue;
            int value = fill.side().sign * (points.get(later).reference() - fill.price());
            distribution.merge(value, fill.size(), Integer::sum);
            total += (long) value * fill.size();
            volume += fill.size();
            if (value < 0) negativeVolume += fill.size();
            count++;
        }
        return new Horizon(horizon * Tape.TICK_MS, count, volume, fullVolume - volume,
                volume == 0 ? null : (double) total / volume,
                volume == 0 ? null : weightedRank(distribution, volume, .5),
                volume == 0 ? null : weightedRank(distribution, volume, .1),
                volume == 0 ? null : (double) negativeVolume / volume);
    }

    private static int weightedRank(TreeMap<Integer, Integer> distribution, int volume, double probability) {
        int rank = (int) Math.ceil(volume * probability);
        for (var entry : distribution.entrySet()) {
            rank -= entry.getValue();
            if (rank <= 0) return entry.getKey();
        }
        throw new IllegalStateException("Invalid weighted markout rank");
    }

    private static FlowProfile flow(List<Point> points, boolean informed) {
        int events = 0;
        int submitted = 0;
        int traded = 0;
        int withinLimit = 0;
        int makerEvents = 0;
        int makerVolume = 0;
        int missingQuote = 0;
        for (Point point : points) {
            if (point.flowSize() == 0 || point.informed() != informed) continue;
            var sweep = point.sweep();
            events++;
            submitted += point.flowSize();
            traded += point.flowSize() - point.trace().unmatched();
            makerVolume += sweep.makerFilled();
            if (sweep.makerFilled() > 0) makerEvents++;
            Integer target = point.aggressor() == Side.BUY ? sweep.askBefore() : sweep.bidBefore();
            if (target == null) {
                missingQuote++;
            } else if ((target - sweep.limit()) * point.aggressor().sign <= 0) {
                withinLimit++;
            }
        }
        return new FlowProfile(informed ? "INFORMED" : "ORDINARY", events, submitted, traded,
                makerVolume, withinLimit, makerEvents, withinLimit - makerEvents, missingQuote);
    }

    private static RiskProfile risk(List<Point> points) {
        int maxLong = 0;
        int maxShort = 0;
        double high = 0;
        double deepest = 0;
        int latestPeak = -1;
        int drawdownPeak = -1;
        int trough = -1;
        int longest = 0;
        long totalAbsolute = 0;
        for (Point point : points) {
            maxLong = Math.max(maxLong, point.inventory());
            maxShort = Math.max(maxShort, -point.inventory());
            totalAbsolute += Math.abs(point.inventory());
            if (point.pnl() >= high) {
                high = point.pnl();
                latestPeak = point.tick();
            } else {
                double loss = high - point.pnl();
                longest = Math.max(longest, point.tick() - latestPeak);
                if (loss > deepest) {
                    deepest = loss;
                    drawdownPeak = latestPeak;
                    trough = point.tick();
                }
            }
        }
        return new RiskProfile(maxLong, maxShort, (double) totalAbsolute / points.size(),
                longest, drawdownPeak, trough, deepest);
    }
}

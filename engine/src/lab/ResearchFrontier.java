package lab;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.ToDoubleFunction;

final class ResearchFrontier {
    record Point(int x, int y, double meanPnl, double lowerTailPnl, double meanDrawdown,
                 double meanInventory, boolean efficient, int dominators) {}
    private record Candidate(int x, int y, double pnl, double tail, double drawdown, double inventory) {}

    private ResearchFrontier() {}

    static List<Point> build(List<Research.Cell> cells, ToDoubleFunction<Research.Observation> pnlMeasure) {
        var candidates = cells.stream().map(cell -> candidate(cell, pnlMeasure)).toList();
        var points = new ArrayList<Point>(candidates.size());
        for (Candidate target : candidates) {
            int better = 0;
            for (Candidate other : candidates) {
                if (dominates(other, target)) better++;
            }
            points.add(new Point(target.x(), target.y(), target.pnl(), target.tail(), target.drawdown(),
                    target.inventory(), better == 0, better));
        }
        return points.stream().sorted(Comparator.comparingDouble(Point::meanDrawdown)
                .thenComparing(Comparator.comparingDouble(Point::meanPnl).reversed())
                .thenComparingInt(Point::x).thenComparingInt(Point::y)).toList();
    }

    private static Candidate candidate(Research.Cell cell, ToDoubleFunction<Research.Observation> pnlMeasure) {
        var values = cell.variants();
        var pnl = ResearchStatistics.describe(values.stream().mapToDouble(pnlMeasure).toArray());
        double meanDrawdown = values.stream().mapToDouble(Research.Observation::drawdown).average().orElseThrow();
        double meanInventory = values.stream().mapToDouble(Research.Observation::peakInventory).average().orElseThrow();
        return new Candidate(cell.x(), cell.y(), pnl.mean(), pnl.lowerTailMean(), meanDrawdown, meanInventory);
    }

    private static boolean dominates(Candidate other, Candidate target) {
        return other.pnl() >= target.pnl() && other.drawdown() <= target.drawdown()
                && (other.pnl() > target.pnl() || other.drawdown() < target.drawdown());
    }
}

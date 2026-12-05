package lab;

import java.util.ArrayList;
import java.util.List;

import static lab.Book.Side;

final class PairAudit {
    enum Matching {
        NO_FLOW, WAITING_FOR_QUOTE, RISK_LIMIT, POST_ONLY_REJECTION, LIMIT_MISSED, BETTER_PRICE,
        QUEUE_AHEAD, FILLED
    }

    record SideResult(Matching matching, Integer quote, int filled, int queueAhead, int betterPriceUnits) {}
    record Event(int tick, Side incoming, int size, int limit, SideResult baseline, SideResult variant,
                 double pnlGap, double changeInGap, double execution, double revaluation, double fees, int inventoryGap) {}
    record Audit(List<Event> events, int fillVolumeDivergences, int quoteDivergences,
                 int peakGapTick, int biggestStepTick, double cumulativeGap) {}

    private PairAudit() {}

    static Audit compare(Simulator.Run baseline, Simulator.Run variant) {
        var events = new ArrayList<Event>(baseline.points().size());
        double previousPnl = 0;
        long previousEdge = 0;
        long previousRevaluation = 0;
        double previousFees = 0;
        int fillVolumeDivergences = 0;
        int quoteDivergences = 0;
        int peakGapTick = 0;
        int biggestStepTick = 0;
        for (int tick = 0; tick < baseline.points().size(); tick++) {
            var a = baseline.points().get(tick);
            var b = variant.points().get(tick);
            var aResult = response(a);
            var bResult = response(b);
            var aAccounting = a.trace().accounting();
            var bAccounting = b.trace().accounting();
            double pnl = b.pnl() - a.pnl();
            long edge = bAccounting.execution() - aAccounting.execution();
            long revaluation = bAccounting.revaluation() - aAccounting.revaluation();
            double fees = bAccounting.fees() - aAccounting.fees();
            var event = new Event(tick, a.aggressor(), a.flowSize(), a.sweep().limit(), aResult, bResult,
                    pnl, pnl - previousPnl, edge - previousEdge, revaluation - previousRevaluation,
                    fees - previousFees, b.inventory() - a.inventory());
            events.add(event);
            if (aResult.filled() != bResult.filled()) fillVolumeDivergences++;
            if (!java.util.Objects.equals(aResult.quote(), bResult.quote())) quoteDivergences++;
            if (Math.abs(pnl) > Math.abs(events.get(peakGapTick).pnlGap())) peakGapTick = tick;
            if (Math.abs(event.changeInGap()) > Math.abs(events.get(biggestStepTick).changeInGap())) biggestStepTick = tick;
            previousPnl = pnl;
            previousEdge = edge;
            previousRevaluation = revaluation;
            previousFees = fees;
        }
        return new Audit(List.copyOf(events), fillVolumeDivergences, quoteDivergences, peakGapTick,
                biggestStepTick, previousPnl);
    }

    private static SideResult response(Simulator.Point point) {
        var sweep = point.sweep();
        boolean buy = point.aggressor() == Side.BUY;
        Integer quote = buy ? sweep.askBefore() : sweep.bidBefore();
        Matching reason;
        if (point.flowSize() == 0) {
            reason = Matching.NO_FLOW;
        } else if (sweep.makerFilled() > 0) {
            reason = Matching.FILLED;
        } else if (quote == null) {
            var arrival = point.trace().arrival();
            var update = arrival == null ? null : buy ? arrival.ask() : arrival.bid();
            reason = sweep.quoteRejected() ? Matching.POST_ONLY_REJECTION
                    : update != null && update.action() == Simulator.QuoteAction.RISK_LIMITED ? Matching.RISK_LIMIT
                    : Matching.WAITING_FOR_QUOTE;
        } else if ((quote - sweep.limit()) * point.aggressor().sign > 0) {
            reason = Matching.LIMIT_MISSED;
        } else if (sweep.executedAtBetterPrices() == point.flowSize()) {
            reason = Matching.BETTER_PRICE;
        } else {
            reason = Matching.QUEUE_AHEAD;
        }
        return new SideResult(reason, quote, sweep.makerFilled(), sweep.queueAheadBefore(), sweep.executedAtBetterPrices());
    }
}

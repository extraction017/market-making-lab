package lab;

import java.util.List;

import static lab.Book.Side;

record TerminalBook(int reference, int inventory, List<Level> bids, List<Level> asks) {
    static final int RESEARCH_TAKER_BPS = 1;

    record Level(int price, int size) {}
    record Closeout(double pnl, long executionEdge, double fees, int closedUnits, int residualUnits, int takerBps) {}

    static TerminalBook capture(Book book, int reference, int inventory) {
        return new TerminalBook(reference, inventory, background(book, Side.BUY), background(book, Side.SELL));
    }

    Closeout closeout(double markedPnl, int takerBps) {
        int size = Math.abs(inventory);
        int remaining = size;
        Side side = inventory > 0 ? Side.SELL : Side.BUY;
        long edge = 0;
        long fee = 0;
        for (Level level : side == Side.SELL ? bids : asks) {
            if (remaining == 0) break;
            int filled = Math.min(remaining, level.size());
            edge += (long) filled * side.sign * (reference - level.price());
            fee += (long) filled * level.price() * takerBps;
            remaining -= filled;
        }
        double fees = fee / 10_000.0;
        return new Closeout(markedPnl + edge - fees, edge, fees, size - remaining, remaining, takerBps);
    }

    private static List<Level> background(Book book, Side side) {
        return book.depth(side, Integer.MAX_VALUE).stream()
                .filter(level -> level.size() > level.ownSize())
                .map(level -> new Level(level.price(), level.size() - level.ownSize())).toList();
    }
}

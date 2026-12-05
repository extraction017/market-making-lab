package lab;

import java.util.List;

import static lab.Book.Side;

record TerminalBook(int reference, int inventory, List<Level> bids, List<Level> asks) {
    record Level(int price, int size) {}

    static TerminalBook capture(Book book, int reference, int inventory) {
        return new TerminalBook(reference, inventory, background(book, Side.BUY), background(book, Side.SELL));
    }

    private static List<Level> background(Book book, Side side) {
        return book.depth(side, Integer.MAX_VALUE).stream()
                .filter(level -> level.size() > level.ownSize())
                .map(level -> new Level(level.price(), level.size() - level.ownSize())).toList();
    }
}

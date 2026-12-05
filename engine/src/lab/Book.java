package lab;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

final class Book {
    enum Side {
        BUY(1), SELL(-1);

        final int sign;

        Side(int sign) {
            this.sign = sign;
        }

        Side opposite() {
            return this == BUY ? SELL : BUY;
        }
    }

    record Trade(long restingId, Side makerSide, int price, int size, boolean strategy) {}
    record Level(int price, int size, int ownSize) {}

    private static final class Order {
        final long id;
        final Side side;
        final int price;
        final boolean strategy;
        int remaining;

        Order(long id, Side side, int price, int size, boolean strategy) {
            this.id = id;
            this.side = side;
            this.price = price;
            this.remaining = size;
            this.strategy = strategy;
        }
    }

    private final TreeMap<Integer, LinkedHashMap<Long, Order>> bids =
            new TreeMap<>(Comparator.reverseOrder());
    private final TreeMap<Integer, LinkedHashMap<Long, Order>> asks = new TreeMap<>();
    private final Map<Long, Order> orders = new HashMap<>();
    private long nextId = 1;

    private TreeMap<Integer, LinkedHashMap<Long, Order>> levels(Side side) {
        return side == Side.BUY ? bids : asks;
    }

    Integer best(Side side) {
        var levels = levels(side);
        return levels.isEmpty() ? null : levels.firstKey();
    }

    long post(Side side, int price, int size, boolean strategy) {
        if (price <= 0 || size <= 0) {
            throw new IllegalArgumentException("Resting orders require positive price and size");
        }
        Integer opposite = best(side.opposite());
        if (opposite != null && (price - opposite) * side.sign >= 0) {
            return 0; // Post-only quote would cross.
        }

        long id = nextId++;
        var order = new Order(id, side, price, size, strategy);
        orders.put(id, order);
        levels(side).computeIfAbsent(price, ignored -> new LinkedHashMap<>()).put(id, order);
        return id;
    }

    void cancel(long id) {
        Order order = orders.remove(id);
        if (order == null) {
            return;
        }
        var side = levels(order.side);
        var level = side.get(order.price);
        level.remove(id);
        if (level.isEmpty()) {
            side.remove(order.price);
        }
    }

    boolean contains(long id) {
        return orders.containsKey(id);
    }

    int remaining(long id) {
        Order order = orders.get(id);
        return order == null ? 0 : order.remaining;
    }

    int ahead(long id) {
        Order order = orders.get(id);
        if (order == null) {
            return 0;
        }
        int ahead = 0;
        for (Order queued : levels(order.side).get(order.price).values()) {
            if (queued.id == id) {
                break;
            }
            ahead += queued.remaining;
        }
        return ahead;
    }

    List<Trade> take(Side aggressor, int limit, int size) {
        var matching = levels(aggressor.opposite());
        List<Trade> trades = new ArrayList<>();
        while (size > 0 && !matching.isEmpty()) {
            var best = matching.firstEntry();
            if ((best.getKey() - limit) * aggressor.sign > 0) {
                break;
            }
            Iterator<Order> queue = best.getValue().values().iterator();
            while (size > 0 && queue.hasNext()) {
                Order resting = queue.next();
                int filled = Math.min(size, resting.remaining);
                trades.add(new Trade(resting.id, resting.side, resting.price, filled, resting.strategy));
                size -= filled;
                resting.remaining -= filled;
                if (resting.remaining == 0) {
                    queue.remove();
                    orders.remove(resting.id);
                }
            }
            if (best.getValue().isEmpty()) {
                matching.pollFirstEntry();
            }
        }
        return trades;
    }

    List<Level> depth(Side side, int count) {
        List<Level> snapshot = new ArrayList<>();
        for (var entry : levels(side).entrySet()) {
            if (snapshot.size() == count) {
                break;
            }
            int size = 0;
            int ownSize = 0;
            for (Order order : entry.getValue().values()) {
                size += order.remaining;
                if (order.strategy) {
                    ownSize += order.remaining;
                }
            }
            snapshot.add(new Level(entry.getKey(), size, ownSize));
        }
        return snapshot;
    }
}

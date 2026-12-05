package lab;

import static lab.Book.Side;

record QuotePolicy(int orderSize, int positionLimit, int repriceTicks, int maxQuoteAgeMs, int adaptiveMode) {
    static final QuotePolicy DEFAULT = new QuotePolicy(4, 0, 1, 0);

    QuotePolicy(int orderSize, int positionLimit, int repriceTicks, int maxQuoteAgeMs) {
        this(orderSize, positionLimit, repriceTicks, maxQuoteAgeMs, 0);
    }

    QuotePolicy {
        if (orderSize < 1 || orderSize > 25 || positionLimit < 0 || positionLimit > 200 ||
                repriceTicks < 1 || repriceTicks > 10 || maxQuoteAgeMs < 0 || maxQuoteAgeMs > 5000 ||
                adaptiveMode < 0 || adaptiveMode > 3) {
            throw new IllegalArgumentException("Invalid quote policy");
        }
    }

    int capacity(Side side, int inventory) {
        return positionLimit == 0 ? orderSize : Math.clamp(positionLimit - side.sign * inventory, 0, orderSize);
    }

    boolean expired(int postedTick, int now) {
        return maxQuoteAgeMs > 0 && (now - postedTick) * Tape.TICK_MS >= maxQuoteAgeMs;
    }
}

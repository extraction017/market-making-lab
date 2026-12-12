package lab;

import static lab.Book.Side;

record QuotePolicy(int orderSize, int positionLimit, int repriceTicks, int maxQuoteAgeMs, int adaptiveMode,
                   @Json.OmitIfNull Integer inventoryRisk) {
    static final QuotePolicy DEFAULT = new QuotePolicy(4, 0, 1, 0);
    static final int DEFAULT_CONTROL_LIMIT = 20;

    QuotePolicy(int orderSize, int positionLimit, int repriceTicks, int maxQuoteAgeMs) {
        this(orderSize, positionLimit, repriceTicks, maxQuoteAgeMs, 0);
    }

    QuotePolicy(int orderSize, int positionLimit, int repriceTicks, int maxQuoteAgeMs, int adaptiveMode) {
        this(orderSize, positionLimit, repriceTicks, maxQuoteAgeMs, adaptiveMode, null);
    }

    QuotePolicy {
        if (orderSize < 1 || orderSize > 25 || positionLimit < 0 || positionLimit > 200 ||
                repriceTicks < 1 || repriceTicks > 10 || maxQuoteAgeMs < 0 || maxQuoteAgeMs > 5000 ||
                adaptiveMode < 0 || adaptiveMode > 3 ||
                (inventoryRisk != null && (inventoryRisk < 0 || inventoryRisk > 10))) {
            throw new IllegalArgumentException("Invalid quote policy");
        }
        if (inventoryRisk != null && inventoryRisk == 0) inventoryRisk = null;
    }

    int effectiveLimit() {
        return positionLimit == 0 && inventoryRisk != null ? DEFAULT_CONTROL_LIMIT : positionLimit;
    }

    int capacity(Side side, int inventory) {
        int limit = effectiveLimit();
        return limit == 0 ? orderSize : Math.clamp(limit - side.sign * inventory, 0, orderSize);
    }

    boolean expired(int postedTick, int now) {
        return maxQuoteAgeMs > 0 && (now - postedTick) * Tape.TICK_MS >= maxQuoteAgeMs;
    }
}

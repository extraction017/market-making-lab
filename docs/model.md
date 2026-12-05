# Simulation model

## Event ordering

Each 250 ms step has one synthetic reference price, one incoming price-limited order, and a background liquidity update when applicable. A strategy receives the reference, computes quotes from its inventory at the start of the step, and schedules a quote update. The simulator applies due updates in submission order before matching the incoming flow. A delay rounds up to the nearest 250 ms step. Depth and P&L snapshots are taken after matching.

A higher bid or lower ask has priority. Resting orders at the same price are filled FIFO at their resting price. A partial fill preserves priority. A quote replacement cancels the existing quote before posting a new one. An unchanged, still-live quote keeps its place. A quote that would cross the best opposite price is rejected. Unfilled aggressive quantity is discarded after the sweep.

Each run has a separate order book. Baseline and variant share immutable reference, direction, size, and price-limit inputs. The strategy never receives the tape's informed-flow tag or future reference values. The UI shows the tag for retrospective inspection.

## Accounting

The engine uses signed inventory and integer price ticks. A buy increases inventory and reduces cash. A sell does the reverse. Maker fees reduce cash on both sides. Cash is held in ten-thousandths of one tick to preserve basis-point fee precision.

At each event, session P&L is cash plus inventory times the current reference. Its attribution reconciles to:

```text
P&L = execution edge + inventory revaluation − fees
execution edge = sum of signed fill quantity × (reference at fill − fill price)
inventory revaluation = sum of inventory before the step × reference change
```

Per-fill markout is the maker-side signed difference between the reference two seconds later and execution price. A good maker buy has a positive markout. The average weights markouts by fill size and omits the final eight steps where the future reference is out of sample.

## Experiment assumptions

- **Adverse selection.** During selected windows, directional flow can reach quotes close to the reference before the synthetic reference moves in that direction. Ordinary flow can reach deeper levels.
- **Queue position.** Resting background liquidity sits two ticks away from the reference. The second run quotes one tick away, gaining price priority while giving up one tick of execution edge.
- **Inventory risk.** The reference drifts down and sell orders are more frequent. The variant reduces its willingness to accumulate long inventory by moving its bid away and its ask closer.
- **Quote latency.** A lagged strategy uses the same policy with delayed quote delivery. The tape is identical across the two runs within this experiment.

The market generator deliberately exposes the mechanism of each lesson. Its reference and aggressive flow are exogenous, background liquidity is stylized, and the simulator carries terminal inventory at the last reference. There is no calibration to exchange data, endogenous reference-price impact, routing, hidden orders or liquidation cost. The paired seed report describes this simulator only.

## Sources

- [Nasdaq Equity 4, Rule 4757](https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/nasdaq-equity-4) describes Nasdaq's price/display/time execution priority. The lab models the visible-order case.
- [Glosten and Milgrom, 1985](https://business.columbia.edu/faculty/research/bid-ask-and-transaction-prices-specialist-market-heterogeneously-informed-traders) connects informed flow and the bid-ask spread. The lab uses a stylized directional-flow mechanism.
- [Avellaneda and Stoikov, 2008](https://math.nyu.edu/inmemoriam/avellaneda/HighFrequencyTrading.pdf) motivates inventory-sensitive quotes. The lab implements a bounded linear heuristic.
- [SEC Rule 605 FAQ](https://www.sec.gov/rules-regulations/staff-guidance/trading-markets-frequently-asked-questions/frequently-asked-questions-rule-605-regulation-nms) is a reference for comparing execution price against a later midpoint. The lab uses a two-second horizon and its own synthetic reference.
- [ABIDES, Byrd et al.](https://arxiv.org/abs/1904.12066) describes a higher-fidelity agent-based simulation with discrete events and configurable latency.

## Replay performance

Run `./scripts/benchmark 500` for a warmed JVM measurement of two runs against one seed per iteration. The measured path includes tape generation, matching, metric aggregation and snapshot capture. It excludes JSON encoding, HTTP and chart rendering. It reports p50/p95 pair time and captured frames per second on the local machine. Use the same JDK and host when comparing changes.

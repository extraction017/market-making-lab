# Simulation model

## Event ordering

Each 250 ms step has one synthetic reference price, one incoming price-limited order, and a background liquidity update when applicable. A strategy receives the reference, computes quotes from its inventory at the start of the step, and schedules a quote update. The simulator applies due updates in submission order before matching the incoming flow. A delay rounds up to the nearest 250 ms step. Depth and P&L snapshots are taken after matching.

A higher bid or lower ask has priority. Resting orders at the same price are filled FIFO at their resting price. A partial fill preserves priority. A quote replacement cancels the existing quote before posting a new one. An unchanged, still-live quote keeps its place. A quote that would cross the best opposite price is rejected. Unfilled aggressive quantity is discarded after the sweep.

Each run has a separate order book. Baseline and variant share immutable reference, direction, size, and price-limit inputs. The strategy never receives the tape's informed-flow tag or future reference values. The UI shows the tag for retrospective inspection.

The guided fill comparison uses the quotes live immediately before matching, after all due updates. Queue ahead counts remaining units at the strategy quote's price on the side the incoming order can trade against. Executed quantity at better prices comes from the same sweep. The replay's depth ladder shows the state after the sweep.

### Quote policy

The configuration specifies a base half-spread, latency, inventory skew, maker fee, quote size, position limit, reprice threshold, maximum quote age and optional adaptive signal rule. On arrival, the engine sizes the bid up to the remaining long capacity and the ask up to the remaining short capacity. Existing orders can keep their priority if their remaining size fits, their price remains within the reprice threshold, and their age has not reached the limit. A forced resize or refresh replaces the resting order with a new order ID.

The adaptive rule sees the eight previously completed events. Each event publishes its incoming quantity and direction after matching, including any discarded remainder. Flow tilt rounds three times the signed-volume fraction to the nearest tick and moves the center by that many ticks. Volatility widening rounds the recent mean absolute reference move and adds up to five ticks to the half-spread. Both decisions also use the current reference and starting inventory. Order lifecycle and quote signals show the inputs, scheduled arrival and final quote handling.

### Finite-horizon inventory control

The optional controller uses the inventory-constrained model of Guéant, Lehalle and Fernandez-Tapia. It assumes a driftless Brownian reference and symmetric fill intensity `A exp(-k δ)` for a unit-size execution at quote distance `δ` ticks. The position grid covers every integer unit from `-Q` to `Q`. The control uses the configured position limit, or 20 units when the field is zero. Risk level zero selects the original heuristic. [Guéant, Lehalle and Fernandez-Tapia, 2013](https://arxiv.org/abs/1105.3115)

For risk level `r`, the model uses `γ = 0.01 r`, price variance `σ² = 4` ticks²/s and `A = 2` per second per side. The configured base half-spread `h` sets `k = γ / expm1(γ h)`. The terminal penalty is quadratic in inventory and uses `c = 0.25 r / Q`. These constants define a synthetic model prior.

```text
v_q(0) = exp(-k c q²)
d v_q / d τ = -α q² v_q + η (v_(q-1) + v_(q+1))
α = k γ σ² / 2
η = A exp(-(γ + k) h)
δ_bid = h + (log v_q - log v_(q+1)) / k
δ_ask = h + (log v_q - log v_(q-1)) / k
```

Here `τ` is the time between the scheduled quote arrival and the final event, floored at zero. The tridiagonal system omits neighbors beyond the cap. The engine advances it in remaining time using four backward Euler substeps per event and a log-space tridiagonal solve. A bounded cache reuses the table across seeds with the same model parameters and session length. The table uses the known session length and no future tape observations.

The decision uses current inventory and the modeled distances. It then applies any configured signal adjustments and linear skew, rounds distances outward and enforces a one-tick minimum from the adjusted center. The side that would increase exposure at the cap is suppressed. On arrival, the live orders are resized against current capacity. Actual fills use the configured size and may be partial, with queue competition, fees and latency applied by the matching engine. The theoretical unit-fill intensity and volatility are independent of that execution process. The model's terminal penalty influences quotes and is excluded from realized accounting.

## Accounting

The engine uses signed inventory and integer price ticks. A buy increases inventory and reduces cash. A sell does the reverse. Maker fees reduce cash on both sides. Cash is held in ten-thousandths of one tick to preserve basis-point fee precision.

At each event, session P&L is cash plus inventory times the current reference. Its attribution reconciles to:

```text
P&L = execution edge + inventory revaluation − fees
execution edge = sum of signed fill quantity × (reference at fill − fill price)
inventory revaluation = sum of inventory before the step × reference change
```

Per-fill markout is the maker-side signed difference between the reference two seconds later and execution price. A good maker buy has a positive markout. The average weights markouts by fill size and omits the final eight steps where the future reference is out of sample.

The markout curve repeats the calculation at several horizons. It reports eligible and excluded volume per horizon. Its percentiles use integer executed units as weights. Drawdown starts from zero P&L and records the largest decline from a previous peak.

The closeout estimate sweeps the final displayed background book in liquidation direction. Research sweeps all available prices and charges a 1 bp taker fee. The Workbench also supports a price limit and alternate fees. The engine excludes the strategy's own liquidity and adds the execution edge relative to the final reference, minus taker fees, to marked P&L. Residual inventory keeps the final mark. Reports expose those units so limited depth is visible alongside the adjusted P&L.

## Experiment assumptions

- **Adverse selection.** During selected windows, directional flow can reach quotes close to the reference before the synthetic reference moves in that direction. Ordinary flow can reach deeper levels.
- **Queue position.** Resting background liquidity sits two ticks away from the reference. The second run quotes one tick away, gaining price priority while giving up one tick of execution edge.
- **Inventory risk.** The reference drifts down and sell orders are more frequent. The variant reduces its willingness to accumulate long inventory by moving its bid away and its ask closer.
- **Quote latency.** A lagged strategy uses the same policy with delayed quote delivery. The tape is identical across the two runs within this experiment.
- **Market regimes.** The tape contains one to six phases. Each starts with a background refresh, then uses its own refresh interval, even as the reference changes. The reference adds a scheduled move every fourth event within the phase and a uniform integer shock on every step after the first. Ordinary order directions, size, limit distance and depth each use independent deterministic streams. A configured fraction of flow can align with nonzero phase drift and receive the informed tag. Stress cases transform one input family and keep the seed streams aligned.

The market generator deliberately exposes the mechanism of each lesson. Its reference and aggressive flow are exogenous, background liquidity is stylized, and session accounting carries terminal inventory at the last reference. The closeout estimate applies a hypothetical sweep to that accounting. The synthetic model uses preset parameters, a single displayed book and an exogenous reference. The paired seed report describes outcomes under those assumptions.

## Research methods

- **Paired sweep.** Each seed creates one immutable tape for every search candidate and its baseline. The objective ranks candidates by paired marked or closeout P&L, downside, or drawdown. An optional minimum mean filled volume filters eligibility using absolute variant volume on search seeds. The disjoint holdout evaluates the winner and reports realized volume. The risk frontier compares mean marked or closeout P&L with mean maximum drawdown across all search cells. It treats equal outcomes as equivalent trade-offs.
- **Uncertainty.** The 95% interval uses 2,000 deterministic bootstrap resamples of the paired differences. Each resample includes one draw per contributing seed. Event studies first aggregate events within a seed, so a busy seed receives the same weight as a quiet contributing seed. The intervals describe variation in the synthetic model. [Paired percentile bootstrap](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html)
- **Policy attribution.** For every subset of changed settings, the engine replays the same tapes. It allocates the paired difference by averaging each setting's marginal effect over all orders of changes. First and last effects and pair interactions expose where a single-order explanation is sensitive to context. [Shapley value lecture notes](https://www.lamsade.dauphine.fr/~airiau/Teaching/CoopGames/2011/coopgames-7%5B8up%5D.pdf)
- **Event study.** Trigger eligibility uses the tape at the event and keeps the first event when windows overlap. Full windows remove horizon-dependent sample changes inside a study. P&L is relative to the snapshot immediately before the trigger. Reference prices are relative to the event, optionally aligned to incoming direction or jump sign.
- **Replay verification.** The manifest hashes typed inputs and runs as UTF-8 JSON records delimited by line feeds. Its version identifies the fingerprint format. This allows repeatability checks between the HTTP API, CLI and saved replay links.

## Stock Replay

The recorded tape contains changes to the provider's top-of-book quote and reported trade prints during regular sessions. Quote size uses the provider's round lots and trade size uses shares. The synthetic Stock Replay demo uses shares for both. The importer merge-sorts ascending provider streams by timestamp at nanosecond precision and places quotes first at an exact tie. The tape stores microsecond timestamps and event order. An event step preserves the ordinal, including ties. Session boundaries follow the New York trading calendar. The chart and snapshot use only observations up to the cursor. [Alpaca trade and quote fields](https://docs.alpaca.markets/us/docs/real-time-stock-pricing-data)

The recorded clock can include closed hours or skip them. At 1× it uses elapsed wall-clock time to move one second in market time for each second within the included schedule. A clock jump moves the display cursor. The strategy state still comes from replaying every earlier event in sequence. A tape records the provider's historical data as of the requested cutoff.

Each quote policy centres its fixed spread on the latest valid two-sided midpoint. Bid and ask prices round outward to cents. A quote becomes eligible after the configured delay and must be passive against the best prices when it arrives. Model fills require a recorded regular print strictly through a resting price. Prints on the quote price, and sale conditions other than `@` with optional odd-lot `I`, provide no execution evidence in this model. Model fills use the resting price, with size bounded by the reported trade, remaining displayed model size and position cap. The tape contains no individual resting order identifiers. Queue priority, aggressor identity, hidden orders and market impact are outside the execution model.

The simulator marks a position at the last valid midpoint, applies the configured per-share fee and clears open quotes between sessions. Inventory and cash carry forward. Both quote policies are evaluated independently over the same tape. Model fills and P&L are hypothetical, and the IEX feed reflects activity on one exchange. [Alpaca feed coverage](https://docs.alpaca.markets/us/docs/market-data-faq)

## Sources

- [Nasdaq Equity 4, Rule 4757](https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/nasdaq-equity-4) describes Nasdaq's price/display/time execution priority. The lab models the visible-order case.
- [Glosten and Milgrom, 1985](https://business.columbia.edu/faculty/research/bid-ask-and-transaction-prices-specialist-market-heterogeneously-informed-traders) connects informed flow and the bid-ask spread. The lab uses a stylized directional-flow mechanism.
- [Avellaneda and Stoikov, 2008](https://math.nyu.edu/inmemoriam/avellaneda/HighFrequencyTrading.pdf) motivates inventory-sensitive quotes and an exponential intensity model for fills.
- [SEC Rule 605 FAQ](https://www.sec.gov/rules-regulations/staff-guidance/trading-markets-frequently-asked-questions/frequently-asked-questions-rule-605-regulation-nms) is a reference for comparing execution price against a later midpoint. The lab uses a two-second horizon and its own synthetic reference.
- [ABIDES, Byrd et al.](https://arxiv.org/abs/1904.12066) describes a higher-fidelity agent-based simulation with discrete events and configurable latency.

## Replay performance

Run `./scripts/benchmark 500` for a warmed JVM measurement of two runs against one seed per iteration. The measured path includes tape generation, matching, snapshot capture, diagnostics and the JSON-record encoding used for fingerprints. It excludes response serialization, HTTP and chart rendering. It reports p50/p95 pair time and captured frames per second on the local machine.

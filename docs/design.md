# Interface research

Market Making Lab is a reproducible market microstructure simulator for comparing two quote rules on the same tape. The main tasks are finding an event, explaining a fill, comparing rules and carrying evidence into a repeatable experiment.

| Reference | Observed workflow | Application in the lab |
| --- | --- | --- |
| [Bookmap](https://bookmap.com/en/features) and [TT Ladder Overlay](https://library-staging.tradingtechnologies.com/tt-trade-surveillance/cluster-view/tt-ladder-overlay/) | Chart activity and price-level depth share a point in market time. | The Workbench places the order book next to the chart and labels its snapshot as after matching. The execution comparison shows order state before matching. |
| [TradingView replay shortcuts](https://www.tradingview.com/blog/en/hotkeys-for-the-bar-replay-20594/) and [Sierra Chart replay controls](https://www.sierrachart.com/index.php?l=doc/ReplayChart.html) | Playback combines continuous time, event stepping, speed and named jumps. | Synthetic playback supports chart scrubbing, event stepping and scoped keyboard shortcuts. Stock Replay offers clock jumps, session navigation and access to the recorded event. |
| [QuantConnect backtest results](https://www.quantconnect.com/docs/v2/cloud-platform/backtesting/results) | Read the outcome, then inspect charts and underlying order events. | Research keeps the holdout verdict above the sweep, frontier and per-seed evidence. The seed can be opened in the Workbench and replayed against the same tape. |
| [WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/) | Controls need visible focus and usable pointer targets. | The main navigation uses links, replay has a focusable keyboard surface and mobile controls remain accessible with the setup rail collapsed. |

Baseline and Variant use consistent colors and marker shapes. Signed returns and buy or sell flow use text as well as color. Synthetic and recorded sources are labeled on the replay where they are used.

Browser tests verify the example fill, keyboard stepping, share-link restoration, an infeasible and a successful sweep, a market program handoff and a paired stock replay on a narrow viewport.

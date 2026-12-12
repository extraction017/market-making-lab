# Market Making Lab

Market Making Lab is a deterministic Java 21 order-book simulator with an interactive React workbench. It starts with one fill and lets you follow the same evidence into a paired strategy study.

![Market Making Lab interactive overview](docs/overview.webp)

On the first visit, choose **Continue tutorial** for four short lessons or **Explore on my own**. The lessons cover markout, queue priority, inventory and how to test a quote rule. Each lesson opens the matching replay or research view. Progress is saved in this browser, and **Tutorial** in the footer reopens the course.

## Walk through one fill

1. Switch between **At fill** and **Two seconds later** on the overview or play the example from the start. The baseline sells four units at 100.02. The synthetic reference rises from 100.00 to 100.14, taking the maker's result from **+2** ticks at execution to a **−12** tick markout after two seconds.
2. Click **Inspect the example fill** to open event 8 at 2.00 s with seed 42. The chart and order book share a cursor. Use **Compare selected fill** to see both quotes before matching, the orders ahead at the same price, and how much each strategy traded.
3. Set **Variant half-spread (ticks)** to **2** and click **Rerun at event**. Both runs execute four units. Open **Diagnostics** to follow order IDs, markout horizons, accounting and displayed depth.

Use **More session actions → Practice blind** for a fresh prediction. With focus on the replay panel, press **Space** to play or pause and the arrow keys to step.

## Research the rule

| Workflow | What you can inspect |
| --- | --- |
| **Parameter sweep** | Search across two quote parameters on shared seeds. Rank by marked or closeout P&L, downside or drawdown. Set a minimum search volume, inspect both P&L–drawdown frontiers and evaluate the winner on separate holdout seeds. |
| **Rule attribution** | Evaluate every combination of changed settings. Compare exact Shapley contributions, first-versus-last effects and pair interactions. |
| **Event study** | Align non-overlapping windows around a tape trigger, pool results by seed, and compare reference, P&L or inventory paths. Jump back into an individual event. |
| **Market Studio** | Compose synthetic phases with distinct price movement, order flow and depth. Inspect realized events, run controlled stresses, or send the tape to the Workbench or Research Lab. |
| **Stock Replay** | Play a multi-session stock tape at market speed or in slow motion. Compare hypothetical fills under two quote policies on the same recorded events. |
| **Notebook** | Save an event with observations, export a notebook, and open a replay link with tape and run fingerprints. |

### Optimize inventory control

In the Workbench, open **Quote policy** and set **Inventory control** to a risk level from 1 to 10. Run a comparison and open **Session diagnostics → Quote signals** to inspect the model's bid and ask distances and the remaining time at quote arrival. The policy solves a finite-horizon inventory model before replay, then sends its quotes through the same matching and latency path as a fixed policy.

This sweep varies inventory risk and spread in a falling market. It requires the variant to fill at least 70 units per search seed on average and ranks eligible configurations by mean paired closeout P&L.

```sh
bash scripts/experiment research --scenario=INVENTORY --aPositionLimit=20 --bPositionLimit=20 \
  --x=INVENTORY_RISK --xStart=0 --xEnd=10 --xStep=2 --y=SPREAD --yStart=1 --yEnd=4 --yStep=1 \
  --objective=MEAN_CLOSEOUT --minMeanVolume=70 --format=summary
```

To reproduce the sweep in the browser, choose **Research → Load inventory example → Run sweep**. The preset uses a 20-unit position limit on both runs and varies **Inventory control risk** from 0 to 10 by 2 and **Half-spread** from 1 to 4 by 1. The closeout metrics show the effect of sweeping available final depth at a 1 bp taker fee, along with any units that remain open.

## Replay a stock

1. Select **Stock Replay → Offline → Open five-day demo**. Press **Play** at **1×** to advance one market second per wall-clock second. Select **0.5×**, **0.25×** or **0.01×** to slow down around a burst of trades. Step by event, jump by a time interval, or select a session. Turn off **Skip closed hours** to include overnight and weekend gaps in the clock.
2. Open **Paired comparison**, select **Run paired comparison**, then **Next hypothetical fill**. Change a half-spread or quote latency and compare inventory, marked P&L and simulated fills at the same recorded events.
3. Use **Save offline copy** to keep a tape in this browser or **Export tape file** to create a portable `.mmtape` recording. In the production build on localhost or HTTPS, select **Enable offline app** while connected. After disconnecting, reopen `http://localhost:3000/#stocks` and select **Open saved tape**. Browser storage is tied to the exact origin. The synthetic demo is cached with the app.

### Free online history with Alpaca

1. Create a free Alpaca Paper Only Account. In the **Paper Trading** dashboard, generate an API key ID and secret. The free **IEX** feed is the default in Stock Replay. [Alpaca Paper Trading](https://docs.alpaca.markets/us/docs/paper-trading)
2. Stop the offline server. On Windows, build the engine with `./scripts/build-engine` in Git Bash, then run `java -cp build/engine lab.Server --paper` from PowerShell. On macOS or Linux, run `./scripts/run --paper` in a terminal. Enter both values in Java's masked prompts. The credentialed server listens on loopback.
3. Open **Stock Replay → Online history**, keep **IEX** selected, choose a ticker and click **Download tape**. IEX covers one US exchange. The offline demo starts with the normal `./scripts/run` command and requires no account or credentials.

For a non-interactive launch, supply `APCA_API_KEY_ID` and `APCA_API_SECRET_KEY` only in the Java process environment. Keep them out of your shell profile, VS Code settings, frontend environment and repository. Paper is the default calendar. Use `MML_ALPACA_CALENDAR` with the value `live` only for a live-account credential.

Choose a US ticker and **Last 7 days** or a shorter interval. Imports follow the exchange calendar for regular sessions, including early closes. IEX covers one exchange. SIP is consolidated, with a delayed option and a latest-data option that requires the corresponding entitlement. Each recording contains up to two million events. Try fewer sessions or IEX for an active ticker. Export or share market data only where your data terms permit it. [Alpaca historical data](https://docs.alpaca.markets/us/docs/market-data-faq) · [Trading calendar](https://docs.alpaca.markets/us/reference/legacycalendar)

## Run locally

Requires a Java 21 JDK, Node.js 22+ and Bash.

```sh
npm --prefix web ci
npm --prefix web run build
./scripts/run
```

Open `http://localhost:3000`. Run the Java checks with `./scripts/test`. For frontend hot reload, leave the Java server running and use `npm --prefix web run dev`.

After building the engine and frontend, run the browser checks with `npm --prefix web exec -- playwright install chromium` and `npm --prefix web run test:e2e`. Playwright starts its own local server and exercises replay, research, market authoring and offline-demo loading.

The CLI uses the same experiment requests as the HTTP API. It supports JSON, CSV and text summaries.

```sh
bash scripts/experiment compare --scenario=ADVERSE --seed=42 --format=summary
bash scripts/experiment research --searchCount=24 --holdoutCount=24 --format=csv > sweep.csv
bash scripts/experiment event-study --trigger=INFORMED_ORDER --lookback=4 --horizon=8 --format=summary
```

## Secret scanning

In PowerShell, install the free Gitleaks CLI and set the hook path once per clone. Run the Git command from the repo root.

```powershell
winget install --id Gitleaks.Gitleaks --exact
git config --local core.hooksPath .githooks
```

Restart VS Code after installing Gitleaks so its Git process sees the updated `PATH`. Standard commits from Source Control use the same Git hook as terminal commits. The hook checks staged content and forced additions, and blocks commits if the scanner is unavailable. An optional `.env.example` may contain blank lines and empty `NAME=` entries. Errors list the path, line and rule. [Gitleaks CLI](https://github.com/gitleaks/gitleaks) · [Git hooks](https://git-scm.com/docs/githooks)

The **Verify** workflow runs the free CLI over the commits in a pull request or push. It can catch credentials added in one commit and removed in a later one. Run `bash scripts/test-secret-scan` with Gitleaks on `PATH` to exercise the hook in a disposable repo. If a real credential has already entered a commit, revoke and regenerate it in the provider dashboard.

## Design

| Area | Responsibility |
| --- | --- |
| `engine/src/lab/Book.java` | Price-time priority, post-only orders, cancel and partial execution |
| `engine/src/lab/Tape.java`, `MarketProgram.java` | Seeded market inputs and programmable regimes |
| `engine/src/lab/Simulator.java`, `QuotePolicy.java`, `InventoryControl.java` | Quote decisions and arrival, finite-horizon inventory control, position limits, matching, fixed-point cash accounting |
| `engine/src/lab/Research.java`, `EventStudy.java`, `PolicyAttribution.java` | Paired sweeps, holdouts, event alignment and exhaustive policy combinations |
| `engine/src/lab/SimulationRequests.java` | Common HTTP and CLI experiment entry points |
| `engine/src/lab/AlpacaHistory.java`, `StockTape.java` | Stock calendar, paginated market-data merge and binary recordings |
| `web/src/stockReplay/` | Timestamp clock, browser library and worker-based stock replay model |

Each pair of runs shares the same seeded, immutable market inputs and uses independent books. The market model is synthetic and designed for controlled experiments. For event ordering, metric definitions, the model's limits and research sources, see [Simulation model](docs/model.md).

The [interface research](docs/design.md) maps the replay and analysis workflows to product references.

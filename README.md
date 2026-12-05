# Market Making Lab

A Java market simulator with an interactive React workbench for exploring why a strategy gets filled, what the fill is worth, and where the risk comes from.

![Market Making Lab workbench](docs/workbench.webp)

## Try the lab

Choose **Adverse selection**, leave the market seed at **42**, and click **Practice blind** to hide the demo results. Predict which run will have the higher two-second markout, then run the comparison. The baseline quotes two ticks from the reference and trades 367 units with a **−0.72 tick** markout. The five-tick variant trades 73 units with a **+7.62 tick** markout. Switch the fill tape to **Worst markout**, inspect a fill, then jump forward two seconds to see the reference move.

The workbench also includes experiments for queue priority, inventory skew and quote latency. Use **P&L attribution** to reconcile results and **Compare 20 seeds** to view the distribution of paired P&L differences. Save configurations in the browser or export a session, including order book snapshots and fills, as JSON.

## Run locally

Requires a Java 21 JDK, Node.js 22+ and Bash.

```sh
npm --prefix web ci
npm --prefix web run build
./scripts/run
```

Open `http://localhost:3000`. Run the Java checks with `./scripts/test`. For frontend hot reload, leave the Java server running and use `npm --prefix web run dev`.

## Design

| Area | Responsibility |
| --- | --- |
| `engine/src/lab/Book.java` | Price-time priority, post-only orders, cancel and partial execution |
| `engine/src/lab/Tape.java` | Reproducible, scenario-specific market reference and incoming flow |
| `engine/src/lab/Simulator.java` | Delayed quotes, inventory, fill markout and P&L attribution |
| `engine/src/lab/Server.java` | JSON comparison and batch endpoints plus static assets |
| `web/src/` | Experiment setup, playback, order book, fill inspection and setup library |

Each pair of runs shares the same seeded, immutable market inputs and uses independent books. The market model is synthetic and designed for controlled experiments. For event ordering, metric definitions, the model's limits and research sources, see [Simulation model](docs/model.md).

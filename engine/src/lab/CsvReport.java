package lab;

import java.io.PrintWriter;
import java.util.Objects;

final class CsvReport {
    private final PrintWriter output;

    CsvReport(PrintWriter output) {
        this.output = output;
    }

    void write(Object report) {
        switch (report) {
            case Simulator.Comparison comparison -> comparison(comparison);
            case Simulator.Batch batch -> batch(batch);
            case Research.Result result -> research(result);
            case MarketPreview.Preview preview -> market(preview);
            case MarketStress.Result result -> stress(result);
            case PolicyAttribution.Report attribution -> attribution(attribution);
            case EventStudy.Report study -> events(study);
            default -> throw new IllegalArgumentException("CSV is unavailable for this command");
        }
    }

    private void comparison(Simulator.Comparison comparison) {
        row("seed", "event", "incoming_side", "incoming_units", "limit_ticks",
                "baseline_outcome", "variant_outcome", "baseline_fill", "variant_fill",
                "pnl_gap", "pnl_gap_step", "execution_gap_step", "revaluation_gap_step", "fee_gap_step",
                "inventory_gap");
        for (var event : comparison.audit().events()) {
            row(comparison.seed(), event.tick(), event.incoming(), event.size(), event.limit(),
                    event.baseline().matching(), event.variant().matching(), event.baseline().filled(),
                    event.variant().filled(), event.pnlGap(), event.changeInGap(), event.execution(),
                    event.revaluation(), event.fees(), event.inventoryGap());
        }
    }

    private void batch(Simulator.Batch batch) {
        row("seed", "baseline_pnl", "variant_pnl", "pnl_difference");
        for (var item : batch.seeds()) row(item.seed(), item.baselinePnl(), item.variantPnl(), item.delta());
    }

    private void research(Research.Result research) {
        row("split", "x", "y", "seed", "baseline_pnl", "variant_pnl", "paired_difference",
                "baseline_drawdown", "variant_drawdown", "baseline_markout", "variant_markout",
                "baseline_closeout_pnl", "variant_closeout_pnl", "closeout_pnl_difference",
                "baseline_residual_units", "variant_residual_units", "variant_volume", "search_mean_volume", "search_eligible");
        for (var cell : research.cells()) {
            for (int i = 0; i < cell.variants().size(); i++) {
                observation("search", cell, research.searchBaselines().get(i), cell.variants().get(i));
            }
        }
        var holdout = research.holdout();
        for (int i = 0; i < holdout.variants().size(); i++) {
            observation("holdout", research.selected(), holdout.baselines().get(i), holdout.variants().get(i));
        }
    }

    private void observation(String split, Research.Cell cell, Research.Observation a, Research.Observation b) {
        row(split, cell.x(), cell.y(), a.seed(), a.pnl(), b.pnl(), b.pnl() - a.pnl(), a.drawdown(), b.drawdown(), a.markout(), b.markout(),
                a.closeoutPnl(), b.closeoutPnl(), b.closeoutPnl() - a.closeoutPnl(), a.residualUnits(), b.residualUnits(),
                b.volume(), cell.meanVolume(), cell.eligible());
    }

    private void market(MarketPreview.Preview preview) {
        row("seed", "phase", "event", "time_ms", "reference_ticks", "incoming_side", "incoming_units",
                "limit_ticks", "informed", "liquidity_refresh", "background_level_units");
        for (var frame : preview.frames()) {
            row(preview.seed(), frame.regime(), frame.tick(), frame.tick() * preview.tickMs(), frame.reference(),
                    frame.aggressor(), frame.size(), frame.reference() + frame.aggressor().sign * frame.reach(),
                    frame.informed(), frame.liquidity().refresh(), frame.liquidity().depth());
        }
    }

    private void stress(MarketStress.Result result) {
        row("shock", "seed", "baseline_pnl", "variant_pnl", "paired_difference",
                "baseline_drawdown", "variant_drawdown", "baseline_volume", "variant_volume");
        for (var item : result.cases()) {
            for (int i = 0; i < item.variants().size(); i++) {
                var a = item.baselines().get(i);
                var b = item.variants().get(i);
                row(item.shock(), a.seed(), a.pnl(), b.pnl(), b.pnl() - a.pnl(), a.drawdown(), b.drawdown(), a.volume(), b.volume());
            }
        }
    }

    private void attribution(PolicyAttribution.Report report) {
        row("setting", "metric", "seed", "contribution", "mean_contribution", "ci_low", "ci_high", "first", "last");
        for (var factor : report.factors()) {
            for (var contribution : factor.contributions()) {
                for (int i = 0; i < contribution.values().size(); i++) {
                    row(factor.change().parameter(), contribution.metric(), report.design().firstSeed() + i,
                            contribution.values().get(i), contribution.shapley().mean(), contribution.interval().low(),
                            contribution.interval().high(), contribution.first(), contribution.last());
                }
            }
        }
    }

    private void events(EventStudy.Report report) {
        row("seed", "event", "direction", "size", "reference", "baseline_fill", "variant_fill",
                "baseline_pnl", "variant_pnl", "pnl_delta", "reference_move");
        for (var item : report.examples()) {
            row(item.seed(), item.tick(), item.direction(), item.size(), item.reference(), item.baselineFill(),
                    item.variantFill(), item.baselinePnl(), item.variantPnl(), item.variantPnl() - item.baselinePnl(),
                    item.referenceMove());
        }
    }

    void row(Object... cells) {
        for (int i = 0; i < cells.length; i++) {
            if (i > 0) output.print(',');
            String value = Objects.toString(cells[i], "");
            if (value.indexOf(',') >= 0 || value.indexOf('"') >= 0 || value.indexOf('\n') >= 0 || value.indexOf('\r') >= 0) {
                output.print('"');
                output.print(value.replace("\"", "\"\""));
                output.print('"');
            } else {
                output.print(value);
            }
        }
        output.print('\n');
    }
}

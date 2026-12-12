import { ArrowDownToLine, ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { download } from '../api'
import { format, type Setup } from '../model'
import { isCloseoutObjective, metrics, objectives, parameters, resultSetup, type Cell, type Metric, type Observation, type ResearchResult, type Summary } from './model'
import { pairSeeds, SeedPlot } from './SeedPlot'
import { RiskFrontier } from './RiskFrontier'
import { SensitivityGrid } from './SensitivityGrid'

function deltaFormat(value: number | null, digits = 1) {
  return format(value, digits, true)
}

function Outcome({ result, onReplay, replayBusy }: { result: ResearchResult; onReplay: (setup: Setup) => void; replayBusy: boolean }) {
  const { holdout, selected, design } = result
  const { summary } = holdout
  const closeout = isCloseoutObjective(design.objective)
  const primary = closeout ? summary.closeoutPnl : summary.pnl
  const { low, high } = closeout ? holdout.meanCloseoutInterval : holdout.meanPnlInterval
  const range = low <= 0 && high >= 0 ? 'The interval includes zero.'
    : high < 0 ? 'The interval lies below zero.' : 'The interval lies above zero.'
  const x = parameters[design.x.parameter]
  const y = parameters[design.y.parameter]

  return <section className="panel featured-panel holdout" aria-labelledby="holdout-title">
    <div className="panel-heading">
      <h2 id="holdout-title">Holdout verdict</h2>
      <span className="research-meta">{holdout.baselines.length} paired seeds</span>
    </div>
    <div className="holdout-body">
      <div className="holdout-pick">
        <div>
          <p>Search selected</p>
          <h3>{x.label} {selected.x}{x.unit && ' ' + x.unit} <span>·</span> {y.label.toLowerCase()} {selected.y}{y.unit && ' ' + y.unit}</h3>
          <p>{objectives[design.objective]}</p>
        </div>
        <button className="secondary small" disabled={replayBusy} onClick={() => onReplay(resultSetup(result, selected, holdout.firstSeed))}>
          Replay first holdout seed <ArrowRight size={14} />
        </button>
      </div>
      <dl className="holdout-values">
        <div><dt>Mean {closeout ? 'closeout ' : ''}P&L difference</dt><dd>{deltaFormat(primary.mean)}<span>tick × unit</span></dd></div>
        <div><dt>95% bootstrap interval</dt><dd>{deltaFormat(low)} to {deltaFormat(high)}<span>tick × unit</span></dd></div>
        <div><dt>Worst-decile mean</dt><dd>{deltaFormat(primary.lowerTailMean)}<span>tick × unit</span></dd></div>
        <div><dt>Variant mean volume</dt><dd>{format(holdout.meanVolume)}<span>units / seed</span></dd></div>
      </dl>
      <p className="research-note">{closeout ? 'Marked' : 'Closeout'} P&L difference {deltaFormat(closeout ? summary.pnl.mean : summary.closeoutPnl.mean)}
        {' '}tick × unit · Residual inventory difference {deltaFormat(summary.residualUnits.mean)} units
        {design.minMeanVolume > 0 && <> · Search volume {format(selected.meanVolume)} units (minimum {design.minMeanVolume})</>}.</p>
      <p className="research-note">{range} The interval reflects seed variation within the synthetic experiment.</p>
    </div>
  </section>
}

function ReportSummary({ summary, metric }: { summary: Summary; metric: Metric }) {
  const distribution = summary[metric]
  return <dl className="report-stats">
    <div><dt>Mean</dt><dd>{deltaFormat(distribution?.mean ?? null)}</dd></div>
    <div><dt>Median</dt><dd>{deltaFormat(distribution?.median ?? null)}</dd></div>
    <div><dt>10th percentile</dt><dd>{deltaFormat(distribution?.p10 ?? null)}</dd></div>
    <div><dt>90th percentile</dt><dd>{deltaFormat(distribution?.p90 ?? null)}</dd></div>
    <div><dt>Std. deviation</dt><dd>{format(distribution?.standardDeviation ?? null)}</dd></div>
    <div><dt>Eligible pairs</dt><dd>{distribution?.count ?? 0}</dd></div>
  </dl>
}

function Evidence({ result, cell, metric, onReplay, replayBusy, onExplain }: {
  result: ResearchResult
  cell: Cell
  metric: Metric
  onReplay: (setup: Setup) => void
  replayBusy: boolean
  onExplain: (setup: Setup) => void
}) {
  const [split, setSplit] = useState<'search' | 'holdout'>('search')
  const [activeSeed, setActiveSeed] = useState<number | null>(null)
  const [sort, setSort] = useState<'seed' | 'low' | 'high'>('seed')
  const isHoldout = split === 'holdout'
  const inspected = isHoldout ? result.selected : cell
  const baselines = isHoldout ? result.holdout.baselines : result.searchBaselines
  const variants = isHoldout ? result.holdout.variants : cell.variants
  const summary = isHoldout ? result.holdout.summary : cell.search
  const pairs = pairSeeds(baselines, variants, metric)
  const actualSeed = activeSeed !== null && pairs.some(pair => pair.seed === activeSeed) ? activeSeed : pairs[0]?.seed ?? null
  const active = pairs.find(pair => pair.seed === actualSeed)
  const rows = sort === 'seed' ? pairs : [...pairs].sort((a, b) => {
    if (a.difference === null) return b.difference === null ? 0 : 1
    if (b.difference === null) return -1
    return sort === 'low' ? a.difference - b.difference : b.difference - a.difference
  })

  function csv() {
    const field = (item: Observation) => [item.pnl, item.drawdown, item.volume, item.peakInventory, item.markout ?? '',
      item.execution, item.revaluation, item.fees, item.closeoutPnl, item.residualUnits].join(',')
    const headers = ['pnl', 'drawdown', 'volume', 'peak_inventory', 'markout', 'execution', 'revaluation', 'fees',
      'closeout_pnl', 'residual_units']
    const header = ['seed', ...headers.map(key => 'baseline_' + key), ...headers.map(key => 'variant_' + key)].join(',')
    const body = pairs.map(pair => pair.seed + ',' + field(pair.baseline) + ',' + field(pair.variant))
    download('market-making-' + split + '-' + inspected.x + '-' + inspected.y + '.csv', [header, ...body].join('\n'), 'text/csv')
  }

  return <section className="panel research-evidence" aria-labelledby="evidence-heading">
    <div className="panel-heading">
      <h2 id="evidence-heading">Seed evidence</h2>
      <div className="segmented" role="group" aria-label="Seed split">
        <button type="button" aria-pressed={!isHoldout} onClick={() => setSplit('search')}>Search cell</button>
        <button type="button" aria-pressed={isHoldout} onClick={() => setSplit('holdout')}>Holdout winner</button>
      </div>
    </div>
    <div className="evidence-body">
      <p>{parameters[result.design.x.parameter].label} {inspected.x} · {parameters[result.design.y.parameter].label} {inspected.y}</p>
      <ReportSummary summary={summary} metric={metric} />
      <SeedPlot pairs={pairs} metric={metric} activeSeed={actualSeed} onSelect={setActiveSeed} />
      {active && <div className="seed-selected">
        <div><strong>Seed {active.seed}</strong>
          <p>Baseline {format(active.baseline[metric], 2)} · Variant {format(active.variant[metric], 2)}
            {' '}· Difference {deltaFormat(active.difference, 2)} {metrics[metric].unit}</p>
        </div>
        <button className="secondary small" disabled={replayBusy} onClick={() => onReplay(resultSetup(result, inspected, active.seed))}>Replay seed <ArrowRight size={14} /></button>
      </div>}
      <div className="evidence-actions">
        <label><span>Sort seeds</span> <select value={sort} onChange={event => setSort(event.target.value as typeof sort)}>
          <option value="seed">Seed number</option><option value="low">Lowest difference</option><option value="high">Highest difference</option>
        </select></label>
        <div className="market-inline">
          <button className="secondary small" onClick={() => onExplain(resultSetup(result, inspected, variants[0].seed))}>Explain this rule</button>
          <button className="secondary small" onClick={csv}><ArrowDownToLine size={14} /> Export paired CSV</button>
        </div>
      </div>
      <div className="table-scroll seed-table">
        <table>
          <thead><tr><th scope="col">Seed</th><th scope="col">Baseline</th><th scope="col">Variant</th><th scope="col">Difference</th></tr></thead>
          <tbody>{rows.map(pair => <tr key={pair.seed} className={pair.seed === actualSeed ? 'active-fill' : ''}>
            <td><button className="inspect" aria-pressed={pair.seed === actualSeed} onClick={() => setActiveSeed(pair.seed)}>{pair.seed}</button></td>
            <td>{format(pair.baseline[metric], 2)}</td><td>{format(pair.variant[metric], 2)}</td><td>{deltaFormat(pair.difference, 2)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  </section>
}

export function ResearchResults({ result, onReplay, replayBusy, onExplain }: {
  result: ResearchResult
  onReplay: (setup: Setup) => void
  replayBusy: boolean
  onExplain: (setup: Setup) => void
}) {
  const resultViews = ['Sensitivity', 'Risk frontier', 'Seed evidence', 'Method'] as const
  const [view, setView] = useState<typeof resultViews[number]>('Sensitivity')
  const [cell, setCell] = useState(() => result.cells.find(item => item.x === result.selected.x && item.y === result.selected.y)!)
  const [metric, setMetric] = useState<Metric>(isCloseoutObjective(result.design.objective) ? 'closeoutPnl' : 'pnl')
  return <div className="column research-results">
    <Outcome result={result} onReplay={onReplay} replayBusy={replayBusy} />
    <div className="research-details">
      <div className="section-switch" role="group" aria-label="Sweep evidence">
        {resultViews.map(item => <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}
      </div>
      <div hidden={view !== 'Sensitivity'}>
        <SensitivityGrid result={result} selected={cell} metric={metric} onCell={setCell} onMetric={setMetric} />
      </div>
      <div hidden={view !== 'Risk frontier'}>
        <RiskFrontier result={result} selected={cell} onSelect={setCell} onReplay={onReplay} replayBusy={replayBusy} />
      </div>
      <div hidden={view !== 'Seed evidence'}>
        <Evidence result={result} cell={cell} metric={metric} onReplay={onReplay} replayBusy={replayBusy} onExplain={onExplain} />
      </div>
      <section className="panel research-method" hidden={view !== 'Method'}>
      <div className="panel-heading"><h2>Method and provenance</h2>
        <button className="secondary small" onClick={() => download('market-making-research-' + result.design.firstSeed + '.json', JSON.stringify(result, null, 2))}>
          <ArrowDownToLine size={14} /> Export report
        </button>
      </div>
      <dl>
        <div><dt>Pairing</dt><dd>Within each seed, all configurations use the same synthetic prices and incoming orders, with an independent book per run.</dd></div>
        <div><dt>Selection</dt><dd>The objective ranks search cells that meet the minimum mean filled volume. Ties favor lower mean drawdown, then lower axis values.</dd></div>
        <div><dt>Holdout interval</dt><dd>The engine resamples paired seed differences 2,000 times and reports the 2.5th and 97.5th percentiles of the sample mean.</dd></div>
        <div><dt>Exposure</dt><dd>Maximum drawdown is the largest drop from a previous P&L peak, starting from zero. The worst-decile mean averages the lowest 10% of differences, rounding the count up.</dd></div>
        <div><dt>Markout sample</dt><dd>Each run weights eligible fills by size. The report averages differences across seeds where both runs had eligible fills.</dd></div>
        <div><dt>Closeout</dt><dd>The engine sweeps final visible background depth with a 1 bp taker fee. Residual units stay marked at the final reference and are reported separately.</dd></div>
      </dl>
      </section>
    </div>
  </div>
}

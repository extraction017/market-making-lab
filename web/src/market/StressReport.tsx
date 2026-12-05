import { ArrowDownToLine, ArrowRight, Gauge } from 'lucide-react'
import { useState } from 'react'
import { download } from '../api'
import { format, type Setup } from '../model'
import { metrics } from '../research/model'
import { pairSeeds, SeedPlot } from '../research/SeedPlot'
import { shocks, stressSetup, type Shock, type StressCase, type StressMetric, type StressResult } from './model'
import { phaseLabels } from './program'

const availableMetrics: StressMetric[] = ['pnl', 'drawdown', 'volume', 'peakInventory']
type Ordering = 'design' | 'difference' | 'variant-tail'

function IntervalPlot({ cases, selected, onSelect }: { cases: StressCase[]; selected: Shock; onSelect: (shock: Shock) => void }) {
  const max = Math.max(1, ...cases.map(item => Math.max(Math.abs(item.meanPnlInterval.low), Math.abs(item.meanPnlInterval.high))))
  const scale = (value: number) => 50 + value / max * 48
  const labels = [-max, 0, max]
  return <figure className="stress-intervals">
    <figcaption><strong>Mean paired P&L difference</strong><span>95% bootstrap intervals · tick × unit</span></figcaption>
    <div className="interval-axis" aria-hidden="true"><span />
      <div>{labels.map(value => <span key={value} style={{ left: scale(value) + '%' }}>{format(value, 0, true)}</span>)}</div>
      <span />
    </div>
    {cases.map(item => {
      const { low, high } = item.meanPnlInterval
      return <button className="interval-row" key={item.shock} aria-pressed={selected === item.shock} onClick={() => onSelect(item.shock)}
        aria-label={shocks[item.shock].label + ', ' + format(item.paired.pnl.mean, 2, true) + ', interval '
          + format(low, 2, true) + ' to ' + format(high, 2, true)}>
        <span>{shocks[item.shock].label}</span>
        <span className="interval-track" aria-hidden="true"><i className="interval-zero" />
          <i className="interval-bar" style={{ left: scale(low) + '%', width: (scale(high) - scale(low)) + '%' }} />
          <i className="interval-mean" style={{ left: scale(item.paired.pnl.mean) + '%' }} />
        </span>
        <strong>{format(item.paired.pnl.mean, 1, true)}</strong>
      </button>
    })}
  </figure>
}

function ShockDifferences({ control, item }: { control: StressCase; item: StressCase }) {
  const fields = [
    { key: 'drift', name: 'Scheduled move' }, { key: 'volatility', name: 'Noise' },
    { key: 'buyShare', name: 'Buy chance' }, { key: 'informedShare', name: 'Informed chance' },
    { key: 'maxOrder', name: 'Max order' }, { key: 'maxReach', name: 'Max reach' },
    { key: 'depth', name: 'Depth' }, { key: 'inside', name: 'Inside offset' }, { key: 'refreshSteps', name: 'Refresh' },
  ] as const
  const rows = item.market.phases.flatMap((phase, index) => {
    const original = control.market.phases[index]
    return fields.flatMap(field => phase[field.key] === original[field.key] ? [] : [{
      label: phaseLabels[phase.kind], index, name: field.name, from: original[field.key], to: phase[field.key],
    }])
  })

  return <details className="diagnostic-details">
    <summary>Inspect parameter changes</summary>
    {rows.length ? <div className="table-scroll">
      <table>
        <thead><tr><th scope="col">Phase</th><th scope="col">Setting</th><th scope="col">Control</th><th scope="col">Stress case</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.index + '-' + row.name}><td>{row.index + 1} · {row.label}</td>
          <td>{row.name}</td><td>{row.from}</td><td>{row.to}</td></tr>)}</tbody>
      </table>
    </div> : <p className="diagnostic-caption">This case uses the control settings.</p>}
  </details>
}

export function StressReport({ result, onReplay, replayBusy }: {
  result: StressResult
  onReplay: (setup: Setup) => void
  replayBusy: boolean
}) {
  const [selected, setSelected] = useState<Shock>('CONTROL')
  const [metric, setMetric] = useState<StressMetric>('pnl')
  const [sort, setSort] = useState<Ordering>('design')
  const [seed, setSeed] = useState(result.design.firstSeed)
  const selectedCase = result.cases.find(item => item.shock === selected)!
  const control = result.cases[0]
  const order = sort === 'design' ? result.cases : [...result.cases].sort((a, b) => sort === 'difference'
    ? a.paired.pnl.mean - b.paired.pnl.mean : a.variant.pnl.lowerTailMean - b.variant.pnl.lowerTailMean)
  const weakest = result.cases.reduce((a, b) => a.variant.pnl.lowerTailMean <= b.variant.pnl.lowerTailMean ? a : b)
  const largestLoss = result.cases.reduce((a, b) => a.paired.pnl.mean <= b.paired.pnl.mean ? a : b)
  const pairs = pairSeeds(selectedCase.baselines, selectedCase.variants, metric)
  const current = pairs.find(pair => pair.seed === seed)!

  function csv() {
    const header = 'shock,seed,baseline_pnl,variant_pnl,delta,baseline_drawdown,variant_drawdown,baseline_volume,variant_volume'
    const rows = result.cases.flatMap(item => item.variants.map((variant, index) => {
      const baseline = item.baselines[index]
      return [item.shock, variant.seed, baseline.pnl, variant.pnl, variant.pnl - baseline.pnl,
        baseline.drawdown, variant.drawdown, baseline.volume, variant.volume].join(',')
    }))
    download('stress-seed-pairs-' + result.design.firstSeed + '.csv', [header, ...rows].join('\n'), 'text/csv')
  }

  return <section className="panel stress-report" aria-labelledby="market-stress-heading">
    <div className="panel-heading">
      <h2 id="market-stress-heading"><Gauge size={17} /> Market stress report</h2>
      <button className="secondary small" onClick={csv}><ArrowDownToLine size={14} /> Export paired CSV</button>
    </div>
    <div className="market-preview-body">
      <p className="market-meta">{result.cases.length} market cases · Seeds {result.design.firstSeed}–{result.design.firstSeed + result.design.count - 1}</p>
      <div className="stress-summary">
        <button onClick={() => setSelected(weakest.shock)}><span>Lowest Variant tail P&L</span>
          <strong>{shocks[weakest.shock].label}</strong><small>{format(weakest.variant.pnl.lowerTailMean, 1, true)} tick × unit</small></button>
        <button onClick={() => setSelected(largestLoss.shock)}><span>Lowest mean paired P&L difference</span>
          <strong>{shocks[largestLoss.shock].label}</strong><small>{format(largestLoss.paired.pnl.mean, 1, true)} tick × unit</small></button>
      </div>
      <IntervalPlot cases={order} selected={selected} onSelect={setSelected} />
      <div className="stress-sort">
        <label>Order cases <select value={sort} onChange={event => setSort(event.target.value as Ordering)}>
          <option value="design">Model order</option><option value="difference">Lowest paired P&L difference</option>
          <option value="variant-tail">Lowest Variant tail P&L</option>
        </select></label>
      </div>
      <section className="stress-focus">
        <div className="market-section-head">
          <div><h3>{shocks[selected].label}</h3><p>{shocks[selected].description}</p></div>
          <label><span className="sr-only">Stress metric</span><select value={metric} onChange={event => setMetric(event.target.value as StressMetric)}>
            {availableMetrics.map(key => <option key={key} value={key}>{metrics[key].label}</option>)}
          </select></label>
        </div>
        <dl className="market-phase-metrics">
          <div><dt>Baseline mean</dt><dd>{format(selectedCase.baseline[metric].mean, 1)}</dd></div>
          <div><dt>Variant mean</dt><dd>{format(selectedCase.variant[metric].mean, 1)}</dd></div>
          <div><dt>Mean paired difference</dt><dd>{format(selectedCase.paired[metric].mean, 1, true)}</dd></div>
          <div><dt>10th percentile of differences</dt><dd>{format(selectedCase.paired[metric].p10, 1, true)}</dd></div>
        </dl>
        <ShockDifferences control={control} item={selectedCase} />
        <SeedPlot pairs={pairs} metric={metric} activeSeed={seed} onSelect={setSeed} />
        <div className="market-event-focus">
          <div><strong>Seed {seed}</strong><p>Baseline {format(current.baseline[metric], 2)} · Variant {format(current.variant[metric], 2)}
            {' '}· Difference {format(current.difference, 2, true)} {metrics[metric].unit}</p></div>
          <button className="secondary small" disabled={replayBusy} onClick={() => onReplay(stressSetup(result, selectedCase, seed))}>Replay this case <ArrowRight size={14} /></button>
        </div>
      </section>
      <p className="diagnostic-caption">Both strategies face the same transformed tape within each seed. The report describes these designed shocks and the configured seeds.</p>
    </div>
  </section>
}

import { plotColors } from '../plotColors'
import { useState } from 'react'
import { format, type Cohort, type Comparison, type Horizon, type RunKey } from '../model'
import { RunLabel } from '../RunLabel'
import { SeriesCanvas } from './SeriesCanvas'

const cohorts: Record<Cohort, string> = {
  ALL: 'All fills',
  INFORMED: 'Informed flow',
  ORDINARY: 'Ordinary flow',
  MAKER_BUY: 'Maker buys',
  MAKER_SELL: 'Maker sells',
}

type Measure = 'mean' | 'median' | 'p10'
const measures: Record<Measure, string> = { mean: 'Weighted mean', median: 'Weighted median', p10: 'Weighted 10th percentile' }

function horizonLabel(ms: number) {
  return ms === 0 ? 'Fill' : ms / 1000 + ' s'
}

function HorizonCard({ run, item, measure }: { run: RunKey; item: Horizon; measure: Measure }) {
  return <section className="trace-step horizon-card">
    <h3><RunLabel run={run} /><strong>{format(item[measure], 2, true)} <small>ticks / unit</small></strong></h3>
    <dl className="trace-definitions">
      <div><dt>Eligible fills</dt><dd>{item.fills}</dd></div>
      <div><dt>Eligible units</dt><dd>{item.volume}</dd></div>
      <div><dt>Units beyond tape end</dt><dd>{item.missingVolume}</dd></div>
      <div><dt>Negative markout volume</dt><dd>{item.negativeShare === null ? '—' : format(item.negativeShare * 100, 1) + '%'}</dd></div>
    </dl>
  </section>
}

export function MarkoutCurve({ data }: { data: Comparison }) {
  const [cohort, setCohort] = useState<Cohort>('ALL')
  const [measure, setMeasure] = useState<Measure>('mean')
  const [index, setIndex] = useState(4)
  const baseline = data.baseline.diagnostics.markouts.find(profile => profile.cohort === cohort)!
  const variant = data.variant.diagnostics.markouts.find(profile => profile.cohort === cohort)!
  const horizons = baseline.horizons.map(item => item.ms)
  const labels = horizons.map(horizonLabel)
  const series = [
    { name: 'Baseline', color: plotColors.baseline, values: baseline.horizons.map(item => item[measure]) },
    { name: 'Variant', color: plotColors.variant, values: variant.horizons.map(item => item[measure]) },
  ]

  return <div className="diagnostic-body">
    <div className="diagnostic-options">
      <label>Fill cohort <select value={cohort} onChange={event => setCohort(event.target.value as Cohort)}>
        {Object.entries(cohorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Statistic <select value={measure} onChange={event => setMeasure(event.target.value as Measure)}>
        {Object.entries(measures).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <p className="diagnostic-caption">Maker-side markout across time horizons · ticks per unit</p>
    {series.some(line => line.values.some(value => value !== null)) ?
      <SeriesCanvas series={series} xValues={horizons} xLabels={labels} active={index} onChange={setIndex}
        label={cohorts[cohort] + ', ' + measures[measure] + ' markout from fill through ' + labels.at(-1)} />
      : <p className="diagnostic-empty">Neither run produced fills for this cohort.</p>}
    <div className="horizon-picker" role="group" aria-label="Markout horizon">
      {labels.map((label, position) => <button key={label} className="secondary small" type="button"
        aria-pressed={position === index} onClick={() => setIndex(position)}>{label}</button>)}
    </div>
    <div className="trace-grid">
      <HorizonCard run="baseline" measure={measure} item={baseline.horizons[index]} />
      <HorizonCard run="variant" measure={measure} item={variant.horizons[index]} />
    </div>
    <details className="diagnostic-details">
      <summary>Inspect all horizons</summary>
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Horizon</th><th scope="col">Baseline</th><th scope="col">Eligible units</th>
            <th scope="col">Variant</th><th scope="col">Eligible units</th></tr></thead>
          <tbody>{labels.map((label, position) => <tr key={label}>
            <td>{label}</td><td>{format(series[0].values[position], 2, true)}</td><td>{baseline.horizons[position].volume}</td>
            <td>{format(series[1].values[position], 2, true)}</td><td>{variant.horizons[position].volume}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
    <p className="diagnostic-caption">The model weights observations by executed units. A longer horizon can exclude more fills at the end of the session.</p>
  </div>
}

import { ArrowDownToLine, ArrowRight, GitBranch, ListChecks, Split } from 'lucide-react'
import { useState } from 'react'
import { download } from '../api'
import { format, type Setup } from '../model'
import { attributionMetrics, attributionSetup, type AttributionMetric, type AttributionReport } from './attributionModel'
import { parameters } from './model'

function Factors({ report, metric, activeSeed }: { report: AttributionReport; metric: AttributionMetric; activeSeed: number }) {
  const unit = attributionMetrics[metric].unit
  const contributions = report.factors.map(factor => ({
    change: factor.change,
    contribution: factor.contributions.find(item => item.metric === metric)!,
  }))
  const maxAbsolute = Math.max(1, ...contributions.map(item => Math.abs(item.contribution.shapley.mean)))
  const total = report.totals.find(item => item.metric === metric)!
  const index = activeSeed - report.design.firstSeed
  const key = attributionMetrics[metric].key
  const difference = report.coalitions.at(-1)!.observations[index][key] - report.coalitions[0].observations[index][key]

  return <section className="panel attribution-factors" aria-labelledby="policy-factors">
    <div className="panel-heading"><h2 id="policy-factors"><Split size={17} /> Contributions by setting</h2>
      <span className="research-meta">{report.coalitions.length} configurations</span>
    </div>
    <div className="attribution-body">
      <div className="attribution-total">
        <div><p>Mean Variant − Baseline</p><strong>{format(total.difference.mean, 2, true)} <small>{unit}</small></strong></div>
        <span>At seed {activeSeed}, the full difference is {format(difference, 2, true)} {unit}.</span>
      </div>
      {contributions.length ? <>
        <div className="factor-bars" aria-label="Mean Shapley contributions" role="list">
          {contributions.map(({ change, contribution }) => {
            const value = contribution.shapley.mean
            const fraction = Math.abs(value) / maxAbsolute * 49
            return <div key={change.parameter} className="factor-bar" role="listitem">
              <span>{parameters[change.parameter].label} <small>{change.baseline} → {change.variant}</small></span>
              <div aria-hidden="true"><i className={value < 0 ? 'negative-factor' : ''} style={{
                left: (value < 0 ? 50 - fraction : 50) + '%', width: fraction + '%',
              }} /></div>
              <strong>{format(value, 2, true)}</strong>
            </div>
          })}
        </div>
        <div className="table-scroll attribution-table">
          <table>
            <thead><tr><th scope="col">Setting</th><th scope="col">Shapley mean</th><th scope="col">95% interval</th>
              <th scope="col">Changed first</th><th scope="col">Changed last</th><th scope="col">At seed {activeSeed}</th></tr></thead>
            <tbody>{contributions.map(({ change, contribution }) => <tr key={change.parameter}>
              <td>{parameters[change.parameter].label}</td><td>{format(contribution.shapley.mean, 2, true)}</td>
              <td>{format(contribution.interval.low, 2, true)} to {format(contribution.interval.high, 2, true)}</td>
              <td>{format(contribution.first, 2, true)}</td><td>{format(contribution.last, 2, true)}</td>
              <td>{format(contribution.values[index], 2, true)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="research-note">The contributions sum to the full difference on each seed. The largest numerical reconciliation residual is {total.reconstructionError.toExponential(2)}.</p>
      </> : <p className="research-note">Both quote rules have the same settings. The paired outcomes are identical.</p>}
    </div>
  </section>
}

function PairEffects({ report, metric }: { report: AttributionReport; metric: AttributionMetric }) {
  const selected = report.interactions.filter(item => item.metric === metric)
    .sort((a, b) => Math.abs(b.mean) - Math.abs(a.mean))
  return <section className="panel" aria-labelledby="pair-effects-heading">
    <div className="panel-heading"><h2 id="pair-effects-heading"><GitBranch size={17} /> Pair interactions at baseline</h2></div>
    <div className="attribution-body">
      <p className="research-note">The joint change minus the two individual changes measures how much the pair departs from an additive response at baseline.</p>
      {selected.length ? <div className="table-scroll">
        <table><thead><tr><th scope="col">Setting pair</th><th scope="col">Mean interaction · {attributionMetrics[metric].unit}</th></tr></thead>
          <tbody>{selected.map(item => <tr key={item.first + item.second}>
            <td>{parameters[item.first].label} + {parameters[item.second].label}</td><td>{format(item.mean, 2, true)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="research-note">This comparison has fewer than two changed settings.</p>}
    </div>
  </section>
}

function Combinations({ report, metric, seed, onReplay, replayBusy }: {
  report: AttributionReport
  metric: AttributionMetric
  seed: number
  onReplay: (setup: Setup) => void
  replayBusy: boolean
}) {
  const [mask, setMask] = useState(report.coalitions.length - 1)
  const coalition = report.coalitions[mask]
  const index = seed - report.design.firstSeed
  const key = attributionMetrics[metric].key
  const base = report.coalitions[0].observations[index][key]
  const value = coalition.observations[index][key]
  const total = report.coalitions.at(-1)!.observations[index][key]

  return <section className="panel" aria-labelledby="coalition-heading">
    <div className="panel-heading"><h2 id="coalition-heading"><ListChecks size={17} /> Inspect a rule combination</h2></div>
    <div className="attribution-body">
      <p className="research-note">Select which settings to take from the Variant. Other settings use the Baseline values.</p>
      <div className="combination-options" role="group" aria-label="Settings taken from the Variant">
        {report.factors.map((factor, position) => {
          const bit = 1 << position
          const parameter = factor.change.parameter
          return <label key={parameter}>
            <input type="checkbox" checked={Boolean(mask & bit)} onChange={() => setMask(current => current ^ bit)} />
            <span>{parameters[parameter].label}</span>
          </label>
        })}
      </div>
      {report.factors.length > 0 && <div className="combination-quick-actions">
        <button className="secondary small" onClick={() => setMask(0)}>Baseline settings</button>
        <button className="secondary small" onClick={() => setMask(report.coalitions.length - 1)}>All Variant settings</button>
      </div>}
      <dl className="report-stats combination-outcome">
        <div><dt>Baseline</dt><dd>{format(base, 2)}</dd></div>
        <div><dt>Combination</dt><dd>{format(value, 2)}</dd></div>
        <div><dt>Full Variant</dt><dd>{format(total, 2)}</dd></div>
        <div><dt>Combination difference</dt><dd>{format(value - base, 2, true)}</dd></div>
      </dl>
      <button className="secondary small" disabled={replayBusy} onClick={() => onReplay(attributionSetup(report, coalition, seed))}>
        Replay combination on seed {seed} <ArrowRight size={14} />
      </button>
    </div>
  </section>
}

export function AttributionResults({ report, onReplay, replayBusy }: {
  report: AttributionReport
  onReplay: (setup: Setup) => void
  replayBusy: boolean
}) {
  const [metric, setMetric] = useState<AttributionMetric>('PNL')
  const [seed, setSeed] = useState(report.design.firstSeed)
  return <div className="column attribution-results">
    <div className="diagnostic-options attribution-controls">
      <label>Outcome <select value={metric} onChange={event => setMetric(event.target.value as AttributionMetric)}>
        {Object.entries(attributionMetrics).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
      </select></label>
      <label>Inspect seed <select value={seed} onChange={event => setSeed(Number(event.target.value))}>
        {report.coalitions[0].observations.map(item => <option key={item.seed}>{item.seed}</option>)}
      </select></label>
      <button className="secondary small" onClick={() => download('policy-attribution-' + report.design.firstSeed + '.json', JSON.stringify(report, null, 2))}>
        <ArrowDownToLine size={14} /> Export attribution
      </button>
    </div>
    <Factors report={report} metric={metric} activeSeed={seed} />
    <PairEffects report={report} metric={metric} />
    <Combinations report={report} metric={metric} seed={seed} onReplay={onReplay} replayBusy={replayBusy} />
  </div>
}

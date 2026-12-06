import { plotColors } from '../plotColors'
import { ArrowDownRight, LandPlot } from 'lucide-react'
import { format, time, type Comparison, type FlowProfile, type RiskProfile, type RunKey } from '../model'
import { RunLabel } from '../RunLabel'
import { Closeout } from './Closeout'
import { SeriesCanvas } from './SeriesCanvas'

function RiskCard({ risk, run, tickMs, onSeek }: { risk: RiskProfile; run: RunKey; tickMs: number; onSeek: (tick: number) => void }) {
  return <section className="trace-step">
    <h3><RunLabel run={run} /></h3>
    <dl className="trace-definitions">
      <div><dt>Max drawdown</dt><dd>{format(risk.maxDrawdown, 2)} tick × unit</dd></div>
      <div><dt>Longest below peak</dt><dd>{time(risk.drawdownTicks, tickMs)}</dd></div>
      <div><dt>Largest long / short</dt><dd>{risk.maxLong} / {risk.maxShort} units</dd></div>
      <div><dt>Mean absolute inventory</dt><dd>{format(risk.meanAbsoluteInventory, 1)} units</dd></div>
    </dl>
    {risk.drawdownTroughTick >= 0 && <button className="secondary small" onClick={() => onSeek(risk.drawdownTroughTick)}>
      Jump to trough <ArrowDownRight size={14} />
    </button>}
  </section>
}

const flowRows: { key: keyof Omit<FlowProfile, 'kind'>; label: string }[] = [
  { key: 'events', label: 'Incoming events' },
  { key: 'submitted', label: 'Incoming units' },
  { key: 'traded', label: 'Total executed units' },
  { key: 'makerVolume', label: 'Strategy units executed' },
  { key: 'withinLimit', label: 'Events with quote within limit' },
  { key: 'makerEvents', label: 'Events with strategy fill' },
  { key: 'blockedByPriority', label: 'Within limit, blocked by priority' },
  { key: 'missingQuote', label: 'Events without live quote' },
]

export function Exposure({ data, run, tick, onSeek }: { data: Comparison; run: RunKey; tick: number; onSeek: (tick: number) => void }) {
  const points = data[run].points
  const current = points[tick]
  const account = current.trace.accounting
  const x = points.map(point => point.tick)
  const xLabels = x.map((value, index) => index % 20 === 0 || index === x.length - 1 ? time(value, data.tickMs) : '')
  const lines = [
    { name: 'Total P&L', color: plotColors.ink, values: points.map(point => point.pnl) },
    { name: 'Execution', color: plotColors.baseline, values: points.map(point => point.trace.accounting.execution) },
    { name: 'Revaluation', color: plotColors.variant, values: points.map(point => point.trace.accounting.revaluation) },
    { name: 'Fees', color: plotColors.negative, values: points.map(point => -point.trace.accounting.fees) },
  ]

  return <div className="diagnostic-body">
    <div className="trace-heading">
      <div><RunLabel run={run} /><strong>P&L components at {time(tick, data.tickMs)}</strong></div>
    </div>
    <div className="account-legend">
      {lines.map(item => <span key={item.name}><i style={{ backgroundColor: item.color }} />{item.name}</span>)}
    </div>
    <SeriesCanvas series={lines} xValues={x} xLabels={xLabels} active={tick} onChange={onSeek}
      label={'Cumulative P&L attribution for ' + run + ' in tick times unit'} />
    <div className="audit-timeline">
      <label htmlFor="account-event">Accounting event</label>
      <input id="account-event" type="range" min={0} max={x.length - 1} value={tick} onChange={event => onSeek(Number(event.target.value))} />
    </div>
    <dl className="attribution-line">
      <div><dt>Execution edge</dt><dd>{format(account.execution, 2, true)}</dd></div>
      <div><dt>Inventory revaluation</dt><dd>{format(account.revaluation, 2, true)}</dd></div>
      <div><dt>Fees paid</dt><dd>{format(account.fees, 2)}</dd></div>
      <div><dt>Marked P&L</dt><dd>{format(current.pnl, 2, true)}</dd></div>
    </dl>
    <p className="diagnostic-caption">Execution edge plus inventory revaluation minus fees equals marked P&L in tick × unit.</p>
    <div className="trace-grid">
      <RiskCard run="baseline" risk={data.baseline.diagnostics.risk} tickMs={data.tickMs} onSeek={onSeek} />
      <RiskCard run="variant" risk={data.variant.diagnostics.risk} tickMs={data.tickMs} onSeek={onSeek} />
    </div>
    <Closeout data={data} />
    <section className="trace-step">
      <h3><LandPlot size={16} /> Execution against incoming flow</h3>
      <div className="table-scroll flow-table">
        <table>
          <thead>
            <tr><th scope="col" rowSpan={2}>Measure</th><th scope="colgroup" colSpan={2}><RunLabel run="baseline" /></th>
              <th scope="colgroup" colSpan={2}><RunLabel run="variant" /></th></tr>
            <tr>{['baseline', 'variant'].flatMap(run => ['Ordinary', 'Informed'].map(label =>
              <th key={run + label} scope="col">{label}</th>))}</tr>
          </thead>
          <tbody>{flowRows.map(row => <tr key={row.key}><th scope="row">{row.label}</th>
            {(['baseline', 'variant'] as const).flatMap(run => data[run].diagnostics.flows.map(flow =>
              <td key={run + flow.kind}>{flow[row.key]}</td>))}</tr>)}</tbody>
        </table>
      </div>
    </section>
  </div>
}

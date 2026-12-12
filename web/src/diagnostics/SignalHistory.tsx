import { plotColors } from '../plotColors'
import { Activity, ArrowLeft, ArrowRight, Radio } from 'lucide-react'
import { useState } from 'react'
import { format, price, signalNames, time, type Comparison, type RunKey } from '../model'
import { RunLabel } from '../RunLabel'
import { SeriesCanvas } from './SeriesCanvas'

type View = 'Observed tape' | 'Quote adjustments'

export function SignalHistory({ data, run, tick, onSeek }: { data: Comparison; run: RunKey; tick: number; onSeek: (tick: number) => void }) {
  const [view, setView] = useState<View>('Quote adjustments')
  const points = data[run].points
  const event = points[tick]
  const { signal, bid, ask, control } = event.trace.decision
  const x = points.map(point => point.tick)
  const xLabels = x.map((value, index) => index % 20 === 0 || index === x.length - 1 ? time(value, data.tickMs) : '')
  const series = view === 'Quote adjustments' && control ? [
    { name: 'Model bid distance', color: plotColors.baseline, values: points.map(point => point.trace.decision.control?.bidDistance ?? null) },
    { name: 'Model ask distance', color: plotColors.variant, values: points.map(point => point.trace.decision.control?.askDistance ?? null) },
  ] : view === 'Quote adjustments' ? [
    { name: 'Quote center shift', color: plotColors.baseline, values: points.map(point => point.trace.decision.signal.centerShift) },
    { name: 'Extra half-spread', color: plotColors.reference, values: points.map(point => point.trace.decision.signal.extraSpread) },
  ] : [
    { name: 'Signed incoming volume', color: plotColors.baseline, values: points.map(point => point.trace.decision.signal.signedUnits) },
    { name: 'Total incoming volume', color: plotColors.variant, values: points.map(point => point.trace.decision.signal.totalUnits) },
  ]
  const usesHistory = data[run].config.policy.adaptiveMode > 0
  const first = Math.max(0, tick - signal.events)
  const observed = points.slice(first, tick)

  return <div className="diagnostic-body signal-history">
    <div className="trace-heading">
      <div><RunLabel run={run} /><strong>{control ? 'Finite-horizon inventory control' : signalNames[data[run].config.policy.adaptiveMode]}</strong></div>
      <div className="segmented" role="group" aria-label="Signal chart">
        {(['Quote adjustments', 'Observed tape'] as const).map(item =>
          <button key={item} type="button" aria-pressed={item === view} onClick={() => setView(item)}>{item}</button>)}
      </div>
    </div>
    <div className="account-legend">
      {series.map(item => <span key={item.name}><i style={{ backgroundColor: item.color }} />{item.name}</span>)}
      <span>{view === 'Observed tape' ? 'units' : 'ticks'}</span>
    </div>
    <SeriesCanvas series={series} xValues={x} xLabels={xLabels} active={tick} onChange={onSeek}
      label={view + ' seen by the ' + run + ' strategy over the tape'} />
    <div className="audit-timeline">
      <label htmlFor="signal-event">Decision event</label>
      <input id="signal-event" type="range" min={0} max={x.length - 1} value={tick} onChange={change => onSeek(Number(change.target.value))} />
    </div>
    <div className="trace-grid">
      <section className="trace-step">
        <h3><Radio size={16} /> Inputs at {time(tick, data.tickMs)}</h3>
        <dl className="trace-definitions">
          <div><dt>Current reference</dt><dd>{price(event.reference)}</dd></div>
          <div><dt>Starting inventory</dt><dd>{format(event.trace.decision.inventory, 0, true)}</dd></div>
          {control && <>
            <div><dt>Position cap</dt><dd>{control.positionLimit} units</dd></div>
            <div><dt>Time from arrival to final event</dt><dd>{(control.remainingMs / 1000).toFixed(2)} s</dd></div>
          </>}
          <div><dt>Previous events in window</dt><dd>{signal.events}</dd></div>
          <div><dt>Prior signed units</dt><dd>{format(signal.signedUnits, 0, true)}</dd></div>
          <div><dt>Mean absolute reference move</dt><dd>{format(signal.meanAbsoluteMove, 2)} ticks</dd></div>
        </dl>
      </section>
      <section className="trace-step">
        <h3><Activity size={16} /> Calculated quote</h3>
        <dl className="trace-definitions">
          <div><dt>Quote center adjustment</dt><dd>{format(signal.centerShift, 0, true)} ticks</dd></div>
          <div><dt>Extra half-spread</dt><dd>{format(signal.extraSpread, 0, true)} ticks</dd></div>
          {control && <div><dt>Model bid / ask distance</dt><dd>{format(control.bidDistance, 2)} / {format(control.askDistance, 2)} ticks</dd></div>}
          <div><dt>Target bid / ask</dt><dd>{price(bid)} / {price(ask)}</dd></div>
          <div><dt>Arrival scheduled for</dt><dd>{time(event.trace.decision.dueTick, data.tickMs)}</dd></div>
        </dl>
        <p>{control ? 'The model distances precede signal adjustments, linear skew and outward tick rounding.'
          : usesHistory ? 'The configured rule applies prior flow or reference variation to the current quote target.'
          : 'This rule uses the displayed half-spread and inventory skew.'}</p>
      </section>
    </div>
    <section className="trace-step">
      <div className="trace-heading"><div><strong>Prior observations used at this decision</strong></div>
        <button className="icon-btn" type="button" aria-label="Previous decision event" disabled={tick === 0} onClick={() => onSeek(tick - 1)}><ArrowLeft size={14} /></button>
        <button className="icon-btn" type="button" aria-label="Next decision event" disabled={tick === x.length - 1} onClick={() => onSeek(tick + 1)}><ArrowRight size={14} /></button>
      </div>
      {observed.length ? <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Event</th><th scope="col">Reference</th><th scope="col">Absolute move</th><th scope="col">Signed incoming units</th></tr></thead>
          <tbody>{observed.map(point => {
            const previous = points[Math.max(0, point.tick - 1)]
            return <tr key={point.tick}>
              <td><button className="inspect" onClick={() => onSeek(point.tick)}>{point.tick}</button></td>
              <td>{price(point.reference)}</td><td>{Math.abs(point.reference - previous.reference)}</td>
              <td>{format(point.flowSize * (point.aggressor === 'BUY' ? 1 : -1), 0, true)}</td>
            </tr>
          })}</tbody>
        </table>
      </div> : <p>The strategy has an empty history at the first event.</p>}
    </section>
    <p className="diagnostic-caption">The model publishes each incoming quantity after matching. Only the prior eight event observations enter the adaptive rule.</p>
  </div>
}

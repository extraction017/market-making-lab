import { plotColors } from '../plotColors'
import { ArrowDownToLine, ArrowDownRight, GitCompareArrows } from 'lucide-react'
import { useState } from 'react'
import { download } from '../api'
import { format, price, time, type Comparison, type MatchOutcome, type PairEvent, type RunKey } from '../model'
import { RunLabel } from '../RunLabel'
import { SeriesCanvas } from './SeriesCanvas'

export const outcomes: Record<MatchOutcome, string> = {
  NO_FLOW: 'No incoming order',
  WAITING_FOR_QUOTE: 'Quote still in flight',
  RISK_LIMIT: 'Position limit blocked quote',
  POST_ONLY_REJECTION: 'Post-only rejection',
  LIMIT_MISSED: 'Incoming limit missed quote',
  BETTER_PRICE: 'Better prices exhausted the order',
  QUEUE_AHEAD: 'Earlier orders used the remaining quantity',
  FILLED: 'Strategy filled',
}

type Sort = 'impact' | 'time' | 'inventory'
type Filter = 'all' | 'fill' | 'matching'

function MatchCard({ event, run }: { event: PairEvent; run: RunKey }) {
  const result = event[run]
  return <section className="trace-step">
    <h3><RunLabel run={run} /></h3>
    <p>{outcomes[result.matching]}</p>
    <dl className="trace-definitions">
      <div><dt>{event.incoming === 'BUY' ? 'Live ask' : 'Live bid'}</dt><dd>{price(result.quote)}</dd></div>
      <div><dt>Same-price queue ahead</dt><dd>{result.quote === null ? '—' : result.queueAhead}</dd></div>
      <div><dt>Units executed at better prices</dt><dd>{result.quote === null ? '—' : result.betterPriceUnits}</dd></div>
      <div><dt>Own units executed</dt><dd>{result.filled}</dd></div>
    </dl>
  </section>
}

function GapChart({ audit, tick, tickMs, onSeek }: { audit: Comparison['audit']; tick: number; tickMs: number; onSeek: (tick: number) => void }) {
  const series = [
    { name: 'Cumulative P&L gap', color: plotColors.baseline, values: audit.events.map(event => event.pnlGap) },
    { name: 'Change at event', color: plotColors.reference, values: audit.events.map(event => event.changeInGap) },
  ]
  const x = audit.events.map(event => event.tick)
  const labels = x.map((item, index) => index % 20 === 0 || index === x.length - 1 ? time(item, tickMs) : '')
  return <div>
    <div className="account-legend">
      {series.map(item => <span key={item.name}><i style={{ backgroundColor: item.color }} />{item.name}</span>)}
    </div>
    <SeriesCanvas series={series} xValues={x} xLabels={labels} active={tick} onChange={onSeek}
      label="Difference in cumulative and event P&L, Variant minus Baseline" />
  </div>
}

function EventList({ data, tick, onSeek }: { data: Comparison; tick: number; onSeek: (tick: number) => void }) {
  const [sort, setSort] = useState<Sort>('impact')
  const [filter, setFilter] = useState<Filter>('all')
  const [limit, setLimit] = useState(12)
  const rows = data.audit.events.filter(event => {
    if (filter === 'fill') return event.baseline.filled !== event.variant.filled
    if (filter === 'matching') return event.baseline.matching !== event.variant.matching
    return true
  }).sort((a, b) => {
    if (sort === 'impact') return Math.abs(b.changeInGap) - Math.abs(a.changeInGap)
    if (sort === 'inventory') return Math.abs(b.inventoryGap) - Math.abs(a.inventoryGap)
    return a.tick - b.tick
  })

  function csv() {
    const header = 'tick,incoming,size,limit,baseline,variant,base_fill,var_fill,pnl_gap,pnl_step,exec_delta,revaluation_delta,fees_delta,inventory_gap'
    const csvRows = rows.map(item => [item.tick, item.incoming, item.size, item.limit, item.baseline.matching, item.variant.matching,
      item.baseline.filled, item.variant.filled, item.pnlGap, item.changeInGap, item.execution, item.revaluation, item.fees, item.inventoryGap].join(','))
    download('paired-replay-seed-' + data.seed + '.csv', [header, ...csvRows].join('\n'), 'text/csv')
  }

  return <div className="audit-event-list">
    <div className="diagnostic-options">
      <label>Event filter <select value={filter} onChange={event => { setFilter(event.target.value as Filter); setLimit(12) }}>
        <option value="all">All events</option><option value="fill">Different fill quantity</option><option value="matching">Different matching outcome</option>
      </select></label>
      <label>Sort events <select value={sort} onChange={event => { setSort(event.target.value as Sort); setLimit(12) }}>
        <option value="impact">Largest P&L change</option><option value="inventory">Largest inventory gap</option><option value="time">Event time</option>
      </select></label>
      <button className="secondary small" onClick={csv}><ArrowDownToLine size={14} /> Export paired events</button>
    </div>
    <div className="table-scroll">
      <table>
        <thead><tr><th scope="col">Time</th><th scope="col">Baseline fill</th><th scope="col">Variant fill</th>
          <th scope="col">P&L gap change</th><th scope="col">Inventory gap</th></tr></thead>
        <tbody>
          {rows.slice(0, limit).map(event => <tr key={event.tick} className={event.tick === tick ? 'active-fill' : ''}>
            <td><button className="inspect" aria-pressed={event.tick === tick} onClick={() => onSeek(event.tick)}>{time(event.tick, data.tickMs)}</button></td>
            <td>{event.baseline.filled}</td><td>{event.variant.filled}</td>
            <td>{format(event.changeInGap, 2, true)}</td><td>{format(event.inventoryGap, 0, true)}</td>
          </tr>)}
          {!rows.length && <tr><td className="empty-table" colSpan={5}>No events match this filter.</td></tr>}
        </tbody>
      </table>
    </div>
    {rows.length > limit && <button className="secondary small" onClick={() => setLimit(current => current + 12)}>Show more events</button>}
  </div>
}

export function PairAudit({ data, tick, onSeek }: { data: Comparison; tick: number; onSeek: (tick: number) => void }) {
  const { audit } = data
  const event = audit.events[tick]
  return <div className="diagnostic-body paired-audit">
    <div className="trace-heading">
      <div><GitCompareArrows size={16} /><strong>Variant − Baseline · Same market tape</strong></div>
      <button className="secondary small" onClick={() => onSeek(audit.biggestStepTick)}>Biggest step <ArrowDownRight size={14} /></button>
      <button className="secondary small" onClick={() => onSeek(audit.peakGapTick)}>Widest gap <ArrowDownRight size={14} /></button>
    </div>
    <GapChart audit={audit} tick={tick} tickMs={data.tickMs} onSeek={onSeek} />
    <div className="audit-timeline">
      <label htmlFor="audit-event">Paired event</label>
      <input id="audit-event" type="range" min={0} max={audit.events.length - 1} value={tick} onChange={change => onSeek(Number(change.target.value))} />
    </div>
    <div className="trace-heading"><div><strong>Event {tick} · {time(tick, data.tickMs)}</strong></div>
      <span className="diagnostic-caption">{event.size ? event.incoming + ' ' + event.size + ' · Limit ' + price(event.limit) : 'Market order quantity was zero.'}</span>
    </div>
    <div className="trace-grid">
      <MatchCard event={event} run="baseline" />
      <MatchCard event={event} run="variant" />
    </div>
    <dl className="attribution-line">
      <div><dt>Execution difference</dt><dd>{format(event.execution, 2, true)}</dd></div>
      <div><dt>Revaluation difference</dt><dd>{format(event.revaluation, 2, true)}</dd></div>
      <div><dt>Fee difference</dt><dd>{format(event.fees, 2, true)}</dd></div>
      <div><dt>P&L gap change</dt><dd>{format(event.changeInGap, 2, true)}</dd></div>
    </dl>
    <p className="diagnostic-caption">{audit.fillVolumeDivergences} events had different strategy fill quantities.
      {' '}{audit.quoteDivergences} had different live prices on the incoming side.</p>
    <EventList data={data} tick={tick} onSeek={onSeek} />
  </div>
}

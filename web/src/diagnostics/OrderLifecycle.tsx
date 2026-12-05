import { ArrowDownRight, ArrowRight, Clock3, Layers3, ListOrdered, Radar } from 'lucide-react'
import { useState } from 'react'
import { format, price, time, type Comparison, type Decision, type Point, type QuoteAction, type QuoteState, type QuoteUpdate, type RunKey } from '../model'
import { RunLabel } from '../Panels'

const actions: Record<QuoteAction, string> = {
  POSTED: 'New order posted',
  KEPT: 'Queue position kept',
  REPRICED: 'Price changed',
  REFRESHED: 'Quote age limit reached',
  RESIZED: 'Quote reduced to fit capacity',
  RISK_LIMITED: 'Position limit blocked entry',
  REJECTED: 'Post-only quote rejected',
}

function Quote({ quote, onTrack }: { quote: QuoteState | null; onTrack: (id: number) => void }) {
  return quote ? <span className="quote-state">
    <button className="inspect" onClick={() => onTrack(quote.id)}>Order {quote.id}</button>
    <span>{quote.remaining} @ {price(quote.price)}</span>
  </span> : <span className="trace-faint">No live order</span>
}

function DecisionCard({ decision, tickMs, title, onSeek, decisionEvent }: {
  decision: Decision
  tickMs: number
  title: string
  onSeek: (tick: number) => void
  decisionEvent: boolean
}) {
  return <section className="trace-step">
    <h3>{decisionEvent ? <Radar size={16} /> : <Clock3 size={16} />}{title}</h3>
    <dl className="trace-definitions">
      <div><dt>Decision time</dt><dd>{time(decision.tick, tickMs)}</dd></div>
      <div><dt>Scheduled arrival</dt><dd>{time(decision.dueTick, tickMs)}</dd></div>
      <div><dt>Observed inventory</dt><dd>{format(decision.inventory, 0, true)}</dd></div>
      <div><dt>Target bid / ask</dt><dd>{price(decision.bid)} / {price(decision.ask)}</dd></div>
      <div><dt>Requested units per side</dt><dd>{decision.size}</dd></div>
    </dl>
    {!decisionEvent && <button className="secondary small" onClick={() => onSeek(decision.tick)}>
      Jump to decision <ArrowDownRight size={14} />
    </button>}
  </section>
}

function ArrivalSide({ title, update, onTrack }: { title: string; update: QuoteUpdate; onTrack: (id: number) => void }) {
  return <div className="arrival-side">
    <div><h4>{title}</h4><p>{actions[update.action]}</p></div>
    <dl>
      <div><dt>Permitted size</dt><dd>{update.capacity}</dd></div>
      <div><dt>Before update</dt><dd><Quote quote={update.previous} onTrack={onTrack} /></dd></div>
      <div><dt>Before sweep</dt><dd><Quote quote={update.live} onTrack={onTrack} /></dd></div>
    </dl>
  </div>
}

function history(points: Point[], orderId: number) {
  return points.flatMap(point => {
    const { trace } = point
    const sides = [trace.arrival?.bid, trace.arrival?.ask]
    const update = sides.find(side => side?.live?.id === orderId || side?.previous?.id === orderId)
    const trade = trace.trades.find(trade => trade.restingId === orderId && trade.strategy)
    const live = [trace.bidAfter, trace.askAfter].find(quote => quote?.id === orderId)
    if (!trade && (!update || update.action === 'KEPT')) return []
    let lifecycle = ''
    if (update?.live?.id === orderId && update.previous?.id !== orderId) lifecycle = 'Posted'
    if (update?.previous?.id === orderId && update.live?.id !== orderId) lifecycle = 'Removed at quote update'
    const execution = trade ? (live ? 'Partial fill of ' : 'Final fill of ') + trade.size : ''
    return [{ tick: point.tick, lifecycle, execution, remaining: live?.remaining ?? 0 }]
  })
}

function OrderHistory({ points, orderId, tickMs, onSeek, onClear }: {
  points: Point[]
  orderId: number
  tickMs: number
  onSeek: (tick: number) => void
  onClear: () => void
}) {
  const rows = history(points, orderId)
  return <section className="tracked-order">
    <div>
      <h3>Order {orderId} history</h3>
      <button className="secondary small" onClick={onClear}>Clear order</button>
    </div>
    <div className="table-scroll">
      <table><thead><tr>
        <th scope="col">Time</th><th scope="col">Action</th><th scope="col">Units live after event</th>
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.tick}>
        <td><button className="inspect" onClick={() => onSeek(row.tick)}>{time(row.tick, tickMs)}</button></td>
        <td>{[row.lifecycle, row.execution].filter(Boolean).join(' · ')}</td><td>{row.remaining}</td>
      </tr>)}</tbody></table>
    </div>
  </section>
}

export function OrderLifecycle({ data, run, tick, onSeek }: { data: Comparison; run: RunKey; tick: number; onSeek: (tick: number) => void }) {
  const [tracked, setTracked] = useState<number | null>(null)
  const points = data[run].points
  const point = points[tick]
  const { trace } = point
  const arriving = trace.arrival

  return <div className="diagnostic-body lifecycle">
    <div className="trace-heading">
      <div><RunLabel run={run} /><strong>Event {point.tick} · {time(point.tick, data.tickMs)}</strong></div>
      <button className="secondary small" disabled={tick === 0} onClick={() => onSeek(tick - 1)}>Previous event</button>
      <button className="secondary small" disabled={tick === points.length - 1} onClick={() => onSeek(tick + 1)}>Next event <ArrowRight size={14} /></button>
    </div>
    <div className="trace-grid">
      <DecisionCard title="Decision at this event" decision={trace.decision} tickMs={data.tickMs} onSeek={onSeek} decisionEvent />
      {arriving ? <DecisionCard title="Update that arrived" decision={arriving.decision} tickMs={data.tickMs}
        onSeek={onSeek} decisionEvent={false} />
        : <section className="trace-step"><h3><Clock3 size={16} /> No quote update due</h3>
          <p>Updates wait for the configured quote delay. The matching engine uses the orders already in the book.</p></section>}
    </div>
    {arriving && <section className="trace-step execution-arrival">
      <h3><Layers3 size={16} /> Quote handling before matching</h3>
      <div className="trace-grid">
        <ArrivalSide title="Bid" update={arriving.bid} onTrack={setTracked} />
        <ArrivalSide title="Ask" update={arriving.ask} onTrack={setTracked} />
      </div>
    </section>}
    <section className="trace-step trace-sweep">
      <h3><ListOrdered size={16} /> Incoming order and executions</h3>
      <p>{point.flowSize === 0 ? 'This event had no incoming quantity.'
        : 'Incoming ' + point.aggressor.toLowerCase() + ' · ' + point.flowSize + ' units · Limit ' + price(point.sweep.limit)}</p>
      {trace.trades.length > 0 && <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Resting order</th><th scope="col">Maker</th><th scope="col">Side</th><th scope="col">Price</th><th scope="col">Quantity</th></tr></thead>
          <tbody>{trace.trades.map(trade => <tr key={trade.restingId}>
            <td>{trade.strategy ? <button className="inspect" onClick={() => setTracked(trade.restingId)}>{trade.restingId}</button> : trade.restingId}</td>
            <td>{trade.strategy ? 'Strategy' : 'Background'}</td><td>{trade.makerSide}</td>
            <td>{price(trade.price)}</td><td>{trade.size}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {trace.unmatched > 0 && <p>The sweep discarded {trace.unmatched} unexecuted incoming units.</p>}
      <dl className="trace-definitions after-quotes">
        <div><dt>Bid after sweep</dt><dd><Quote quote={trace.bidAfter} onTrack={setTracked} /></dd></div>
        <div><dt>Ask after sweep</dt><dd><Quote quote={trace.askAfter} onTrack={setTracked} /></dd></div>
        <div><dt>Inventory after sweep</dt><dd>{format(point.inventory, 0, true)}</dd></div>
      </dl>
    </section>
    {tracked !== null && <OrderHistory points={points} orderId={tracked} tickMs={data.tickMs} onSeek={onSeek} onClear={() => setTracked(null)} />}
  </div>
}

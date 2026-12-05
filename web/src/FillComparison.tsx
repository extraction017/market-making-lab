import { GitCompareArrows } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { RunLabel } from './Panels'
import { format, halfSpreadSetting, price, time, type Comparison, type Fill, type MatchOutcome, type Point, type RunKey } from './model'

function SweepResult({ point, run, halfSpread, matching }: { point: Point; run: RunKey; halfSpread: number; matching: MatchOutcome }) {
  const { sweep } = point
  const buy = point.aggressor === 'BUY'
  const quote = buy ? sweep.askBefore : sweep.bidBefore
  const remaining = point.flowSize - sweep.executedAtBetterPrices
  let explanation = ''
  switch (matching) {
    case 'RISK_LIMIT': explanation = 'The position limit blocked a new quote on this side.'; break
    case 'POST_ONLY_REJECTION': explanation = 'The post-only update would have crossed the book, leaving this side without a live quote.'; break
    case 'WAITING_FOR_QUOTE': explanation = 'The first quote update was still in flight.'; break
    case 'LIMIT_MISSED': explanation = buy ? 'The buy limit was below the live ask.' : 'The sell limit was above the live bid.'; break
    case 'BETTER_PRICE': explanation = 'Better-priced orders took the entire incoming quantity.'; break
    case 'QUEUE_AHEAD': explanation = `The remaining quantity (${remaining}) went to earlier orders at your price.`; break
  }

  return <div className="sweep-run">
    <h3><RunLabel run={run} /> <small>{halfSpread}-tick half-spread</small></h3>
    <dl>
      <div><dt>Live bid / ask</dt><dd>{price(sweep.bidBefore)} / {price(sweep.askBefore)}</dd></div>
      <div><dt>{buy ? 'Ask' : 'Bid'} queue ahead</dt><dd>{quote === null ? '—' : sweep.queueAheadBefore}</dd></div>
      <div><dt>Executed at better prices</dt><dd>{quote === null ? '—' : sweep.executedAtBetterPrices}</dd></div>
      <div><dt>Your executed quantity</dt><dd>{sweep.makerFilled}</dd></div>
    </dl>
    {explanation && <p>{explanation}</p>}
  </div>
}

export function FillComparison({ data, fill, tick, busy, onSeek, onRerun }: {
  data: Comparison
  fill: Fill
  tick: number
  busy: boolean
  onSeek: (tick: number) => void
  onRerun: (halfSpread: number) => Promise<string | undefined>
}) {
  const [spread, setSpread] = useState(data.variant.config.halfSpread)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [fill.tick])

  const event = data.baseline.points[fill.tick]
  const matching = data.audit.events[fill.tick]
  const horizon = fill.tick + data.markoutMs / data.tickMs
  const atFill = tick === fill.tick
  const reference = atFill ? fill.reference : tick === horizon ? fill.futureReference : null
  const buy = fill.side === 'BUY'
  const markout = atFill ? (buy ? 1 : -1) * (fill.reference - fill.price) : fill.markout

  return <section className="panel fill-comparison" aria-labelledby="fill-comparison-heading">
    <div className="panel-heading">
      <div>
        <h2 id="fill-comparison-heading" ref={heading} tabIndex={-1}><GitCompareArrows size={17} /> Guided fill comparison</h2>
        <p className="chart-meta">Seed {data.seed} · Event {fill.tick} · {time(fill.tick, data.tickMs)}</p>
      </div>
      <div className="segmented" role="group" aria-label="Fill replay time">
        <button aria-pressed={atFill} onClick={() => onSeek(fill.tick)}>At fill</button>
        <button aria-pressed={tick === horizon} disabled={fill.futureReference === null} onClick={() => onSeek(horizon)}>+2 s</button>
      </div>
    </div>
    <div className="comparison-body">
      <p className="comparison-event">Incoming {event.aggressor.toLowerCase()} · Quantity {event.flowSize} ·
        {' '}Limit {price(event.sweep.limit)} · {event.informed ? 'Informed flow' : 'Ordinary flow'}</p>
      <p>Quotes are captured after due updates and just before matching. Better prices trade first, then earlier orders at the same price.</p>
      <div className="sweep-grid">
        <SweepResult point={event} run="baseline" matching={matching.baseline.matching} halfSpread={data.baseline.config.halfSpread} />
        <SweepResult point={data.variant.points[fill.tick]} run="variant" matching={matching.variant.matching} halfSpread={data.variant.config.halfSpread} />
      </div>
      <p>Both books face identical orders and the same synthetic reference. The tape schedules informed flow around reference moves and shows its tag in replay.</p>
      <div className="markout-detail" aria-live="polite">
        <h3>{atFill ? 'Execution edge at fill' : tick === horizon ? 'Baseline markout after 2 s' : 'Baseline fill markout'}</h3>
        {reference === null ? <p>Choose a fill replay time to see the calculation.</p> : <>
          <p>Maker {fill.side.toLowerCase()} · Fill price {price(fill.price)} · Synthetic reference {price(reference)}</p>
          <p className="markout-formula">{buy ? 'Reference − fill' : 'Fill − reference'} =
            {' '}{format(buy ? reference : fill.price, 0)} − {format(buy ? fill.price : reference, 0)} =
            {' '}<strong className={markout !== null && markout < 0 ? 'negative' : 'positive'}>{format(markout, 0, true)} ticks per unit</strong></p>
        </>}
        {fill.futureReference === null && <p>The tape ends before the two-second reference is available.</p>}
      </div>
      <form className="spread-rerun" onSubmit={async event => {
        event.preventDefault()
        setError('')
        setError(await onRerun(spread) ?? '')
      }}>
        <label htmlFor="rerun-spread">Variant half-spread (ticks)</label>
        <input id="rerun-spread" type="number" required min={halfSpreadSetting.min} max={halfSpreadSetting.max}
          step={halfSpreadSetting.step} disabled={busy} value={Number.isNaN(spread) ? '' : spread}
          onChange={event => setSpread(event.target.valueAsNumber)} />
        <button className="secondary small" disabled={busy || spread === data.variant.config.halfSpread}>
          Rerun at event
        </button>
      </form>
      {error && <p className="negative" role="alert">{error}</p>}
    </div>
  </section>
}

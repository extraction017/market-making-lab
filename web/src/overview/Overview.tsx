import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Clock3, Compass, Layers3, Scale, Waves } from 'lucide-react'
import { useState } from 'react'
import { format, lessons, price, time, type Comparison, type Scenario } from '../model'
import { ReferencePreview } from './ReferencePreview'
import './overview.css'

const demoEvent = 8
const experiments = {
  ADVERSE: { icon: Waves, summary: 'A buyer trades before the price moves. See who takes the other side.' },
  QUEUE: { icon: Layers3, summary: 'See how one tick moves a quote ahead of competing orders.' },
  INVENTORY: { icon: Scale, summary: 'Follow the risk that builds when a market maker keeps buying.' },
  LATENCY: { icon: Clock3, summary: 'Watch an old quote get hit while its replacement is in flight.' },
}

function Story({ data, onInspect, replayBusy }: { data: Comparison | null; onInspect: () => void; replayBusy: boolean }) {
  const [chapter, setChapter] = useState<0 | 1>(0)
  const fill = data?.baseline.fills.find(item => item.tick === demoEvent)
  const last = demoEvent + (data ? data.markoutMs / data.tickMs : 8)
  const tick = chapter === 0 ? demoEvent : last
  const event = data?.baseline.points[demoEvent]
  const variant = data?.variant.points[demoEvent]
  const current = data?.baseline.points[tick]
  const fillEdge = fill ? (fill.side === 'BUY' ? 1 : -1) * (fill.reference - fill.price) : null
  const result = chapter === 0 ? fillEdge : fill?.markout ?? null
  const market = chapter === 0 ? 'The closer quote sells first.' : 'The price moves against the seller.'
  const explanation = chapter === 0
    ? 'An incoming buyer reaches the baseline ask. The variant’s ask sits beyond the buyer’s limit.'
    : 'Two seconds later, the synthetic reference is above the sale price. The fill has a negative markout.'

  return <section className="story" aria-labelledby="story-heading">
    <div className="story-header">
      <div>
        <p>Synthetic market · Seed 42</p>
        <h2 id="story-heading">One order, two outcomes.</h2>
      </div>
      <div className="story-switch" role="group" aria-label="Story time">
        <button type="button" aria-pressed={chapter === 0} onClick={() => setChapter(0)}>At fill</button>
        <button type="button" aria-pressed={chapter === 1} onClick={() => setChapter(1)}>Two seconds later</button>
      </div>
    </div>
    <figure className="story-figure">
      <figcaption className="story-legend">
        <span><i /> Market reference</span>
        <span><i /> Baseline fill price</span>
      </figcaption>
      {data && fill ? <ReferencePreview points={data.baseline.points.slice(0, last + 1)}
        tick={tick} tickMs={data.tickMs} eventTick={demoEvent} fillPrice={fill.price} />
        : <div className="story-await">Waiting for the example tape</div>}
    </figure>
    <div className="story-result" aria-live="polite">
      <div>
        <p className="story-instant">{data ? time(tick, data.tickMs) : 'Market event'} · Reference {price(current?.reference ?? null)}</p>
        <h3>{market}</h3>
        <p>{explanation}</p>
      </div>
      <div className="story-number">
        <strong className={result !== null && result < 0 ? 'negative' : undefined}>{format(result, 0, true)}</strong>
        <span>{chapter === 0 ? 'ticks at execution' : 'ticks after 2 seconds'}</span>
      </div>
    </div>
    <div className="story-order">
      <span><i /> Baseline <strong>{event ? event.sweep.makerFilled + ' sold' : '—'}</strong></span>
      <span><i /> Variant <strong>{variant ? variant.sweep.makerFilled + ' sold' : '—'}</strong></span>
      <button onClick={onInspect} disabled={replayBusy}>Inspect this fill <ArrowDownRight size={15} /></button>
    </div>
  </section>
}

export function Overview({ demo, replayBusy, onOpen, onResearch, onMarket }: {
  demo: Comparison | null
  replayBusy: boolean
  onOpen: (scenario: Scenario, anchor?: number) => void
  onResearch: () => void
  onMarket: () => void
}) {
  return <div className="overview">
    <section className="intro" aria-labelledby="intro-heading">
      <div className="intro-text">
        <p className="intro-context"><span /> Interactive market simulator</p>
        <h1 id="intro-heading">What makes<br /> a <em>good fill?</em></h1>
        <p className="intro-description">Run two market makers through the same market. Follow the orders they place, what they trade, and what those fills are worth seconds later.</p>
        <div className="intro-actions">
          <button className="overview-primary" disabled={replayBusy} onClick={() => onOpen('ADVERSE', demoEvent)}>Explore the example <ArrowRight size={19} /></button>
          <button className="overview-link" onClick={onResearch}>Research Lab <ArrowUpRight size={15} /></button>
        </div>
      </div>
      <Story data={demo} onInspect={() => onOpen('ADVERSE', demoEvent)} replayBusy={replayBusy} />
    </section>
    <section className="overview-experiments" aria-labelledby="experiments-heading">
      <header>
        <h2 id="experiments-heading">Choose an experiment</h2>
        <p>Each changes one quote rule so you can trace the effect.</p>
      </header>
      <div className="overview-grid">
        {(Object.keys(experiments) as (keyof typeof experiments)[]).map(key => {
          const entry = experiments[key]
          const Icon = entry.icon
          return <button className="experiment-card" key={key} disabled={replayBusy} onClick={() => onOpen(key)}>
            <span className="experiment-icon"><Icon size={20} /></span>
            <span className="experiment-card-content"><strong>{lessons[key].title}</strong><span>{entry.summary}</span></span>
            <ArrowUpRight className="experiment-arrow" size={17} />
          </button>
        })}
      </div>
    </section>
    <section className="overview-research" aria-labelledby="overview-research-title">
      <div className="overview-research-icon"><BarChart3 size={27} /></div>
      <div><h2 id="overview-research-title">One run tells a story. A sweep tests it.</h2>
        <p>Change two quote parameters at a time, compare paired results, and evaluate the search winner on a new set of seeds.</p></div>
      <button className="overview-link" onClick={onResearch}>Open Research Lab <ArrowRight size={17} /></button>
    </section>
    <section className="overview-research" aria-labelledby="overview-market-title">
      <div className="overview-research-icon"><Compass size={27} /></div>
      <div><h2 id="overview-market-title">Build a market and test its extremes.</h2>
        <p>Combine regimes with different liquidity and flow. Then check how the same quote rules behave under controlled shocks.</p></div>
      <button className="overview-link" onClick={onMarket}>Open Market Studio <ArrowRight size={17} /></button>
    </section>
  </div>
}

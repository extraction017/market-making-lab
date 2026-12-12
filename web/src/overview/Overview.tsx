import { ArrowRight, Clock3, FlaskConical, Layers3, ListOrdered, Pause, Play, RotateCcw, TrendingDown, Waves } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { format, lessons, price, time, type Fill, type Scenario } from '../model'
import { ReferencePreview } from './ReferencePreview'
import './overview.css'

const fillPauseMs = 820
const experiments = [
  ['ADVERSE', 'A buyer trades just before the price rises.', TrendingDown],
  ['QUEUE', 'A one-tick improvement changes who fills first.', ListOrdered],
  ['INVENTORY', 'Repeated buys build a position as the price falls.', Waves],
  ['LATENCY', 'A resting quote trades while its replacement is in flight.', Clock3],
] as const

export interface ReplayExample {
  seed: number
  tickMs: number
  markoutMs: number
  references: number[]
  fill: Fill
  variantUnits: number
}

function Story({ data, failure, onRetry }: { data: ReplayExample | null; failure: boolean; onRetry: () => void }) {
  const [clock, setClock] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const clockRef = useRef(clock)
  const step = data?.tickMs ?? 250
  const fill = data?.fill
  const demoEvent = fill?.tick ?? 8
  const fillTime = demoEvent * step
  const endTime = fillTime + (data?.markoutMs ?? 2000) + fillPauseMs
  const elapsed = clock ?? endTime
  const position = elapsed < fillTime ? elapsed / step : Math.max(demoEvent, (elapsed - fillPauseMs) / step)
  const tick = Math.floor(position)
  const last = (endTime - fillPauseMs) / step
  const ready = Boolean(fill)
  const current = data?.references[tick]
  const filled = tick >= demoEvent
  const finished = tick >= last
  const atFill = tick === demoEvent
  const pulse = elapsed >= fillTime && elapsed < fillTime + fillPauseMs ? (elapsed - fillTime) / fillPauseMs : null
  const result = finished ? fill?.markout ?? null
    : filled && fill && current !== undefined ? (fill.side === 'BUY' ? 1 : -1) * (current - fill.price) : null

  function moveTo(next: number) {
    clockRef.current = next
    setClock(next)
  }

  useEffect(() => {
    if (!playing) return
    let frame = 0
    let previous = 0
    const origin = clockRef.current ?? fillTime + fillPauseMs
    const started = performance.now()

    function advance(now: number) {
      const next = Math.min(endTime, origin + (now - started) * 1.25)
      if (now - previous >= 32 || next === endTime) {
        moveTo(next)
        previous = now
      }
      if (next === endTime) setPlaying(false)
      else frame = requestAnimationFrame(advance)
    }

    function pauseWhenHidden() {
      if (document.hidden) setPlaying(false)
    }

    frame = requestAnimationFrame(advance)
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', pauseWhenHidden)
    }
  }, [endTime, fillTime, playing])

  function seek(next: number) {
    setPlaying(false)
    moveTo(next * step + (next >= demoEvent ? fillPauseMs : 0))
  }

  function toggle() {
    if (!playing && (finished || clockRef.current === null)) moveTo(0)
    setPlaying(!playing)
  }

  return <section className="story" aria-labelledby="story-heading">
    <header className="story-header">
      <div>
        <p className="story-source">Synthetic tape{data && ' · Seed ' + data.seed}</p>
        <h2 id="story-heading">Adverse selection</h2>
      </div>
      <div className="story-switch" role="group" aria-label="Example time">
        <button type="button" disabled={!ready} aria-pressed={atFill} onClick={() => seek(demoEvent)}>At fill</button>
        <button type="button" disabled={!ready} aria-pressed={finished} onClick={() => seek(last)}>Two seconds later</button>
      </div>
    </header>
    <figure className="story-figure">
      <figcaption className="story-legend">
        <span><i /> Market reference</span>
        <span><i /> Baseline fill price</span>
      </figcaption>
      {data && fill ? <ReferencePreview references={data.references} position={position} pulse={pulse}
        tickMs={step} endTick={last} eventTick={demoEvent} fillPrice={fill.price} />
        : <div className="story-await" role="status">{failure
          ? <div>Example tape unavailable <button className="story-play" type="button" onClick={onRetry} aria-label="Retry example"><RotateCcw size={15} /></button></div>
          : 'Loading the example tape…'}</div>}
    </figure>
    <div className="story-transport">
      <button className="story-play" type="button" disabled={!ready}
        aria-label={playing ? 'Pause example' : finished ? 'Replay example' : 'Play example'} onClick={toggle}>
        {playing ? <Pause size={15} /> : finished ? <RotateCcw size={15} /> : <Play size={15} />}
      </button>
      <div className="story-track">
        <span className="story-progress" aria-hidden="true" style={{ transform: `scaleX(${position / last})` }} />
        <span className="story-fill-marker" aria-hidden="true" style={{ left: `${demoEvent / last * 100}%` }} />
        <span className="story-playhead" aria-hidden="true" style={{ left: `${position / last * 100}%` }} />
        <input aria-label="Example timeline" aria-valuetext={time(tick, step)} type="range" min={0} max={last} value={tick}
          disabled={!ready} onChange={event => seek(Number(event.target.value))} />
      </div>
      <span className="story-clock">{time(tick, step)}</span>
    </div>
    <div className="story-result" aria-live={playing ? 'off' : 'polite'}>
      <div className="story-number" data-negative={result !== null && result < 0}>
        <strong>{format(result, 0, true)}</strong>
        <span>{finished ? 'ticks after 2 seconds' : atFill ? 'ticks at execution' : 'ticks vs. fill'}</span>
      </div>
      <div className="story-reading">
        <p>{!ready ? 'Two quotes face the same incoming order.'
          : finished ? 'The reference rises above the sale price. The fill has a negative markout.'
            : filled ? 'The buyer reaches the baseline ask. The variant’s ask is beyond the buyer’s limit.'
              : 'Both market makers quote against the same reference.'}</p>
        {current !== undefined && <p className="story-instant">Reference {price(current)}</p>}
      </div>
    </div>
    {data && fill && <div className="story-order">
      <span>Baseline <strong>{filled ? fill.size + ' sold' : '—'}</strong></span>
      <span>Variant <strong>{filled ? data.variantUnits + ' sold' : '—'}</strong></span>
      <span>Fill price <strong>{filled ? price(fill.price) : '—'}</strong></span>
    </div>}
  </section>
}

export function Overview({ demo, demoFailed, onRetry, replayBusy, onOpen, onResearch, onMarket,
  welcome, tutorialLabel, onTutorial, onExplore }: {
  demo: ReplayExample | null
  demoFailed: boolean
  onRetry: () => void
  replayBusy: boolean
  onOpen: (scenario: Scenario, anchor?: number) => void
  onResearch: () => void
  onMarket: () => void
  welcome: boolean
  tutorialLabel: string
  onTutorial: () => void
  onExplore: () => void
}) {
  const exampleButton = useRef<HTMLButtonElement>(null)
  return <div className="overview">
    <section className="intro" aria-labelledby="intro-heading">
      <div className="intro-inner">
        <div className="intro-text">
          <h1 id="intro-heading">What is a fill worth?</h1>
          <p>Replay the same market with two quote rules. Follow an order from queue position to execution, then measure what happens to its edge.</p>
          {welcome ? <section className="intro-welcome" aria-labelledby="welcome-heading">
            <h2 id="welcome-heading">First time in the lab?</h2>
            <p>Four short lessons cover fills, order books, inventory and how to test a quote rule.</p>
            <div className="intro-actions">
              <button className="overview-primary" type="button" onClick={onTutorial}>Continue tutorial <ArrowRight size={16} /></button>
              <button className="secondary" type="button" onClick={() => {
                onExplore()
                requestAnimationFrame(() => exampleButton.current?.focus())
              }}>Explore on my own</button>
            </div>
          </section> : <div className="intro-actions">
            <button ref={exampleButton} className="overview-primary" disabled={replayBusy} onClick={() => onOpen('ADVERSE', demo?.fill.tick ?? 8)}>
              Inspect the example fill <ArrowRight size={18} />
            </button>
            <button className="secondary" onClick={onResearch}>Open Research Lab</button>
            <button className="secondary" onClick={onTutorial}>{tutorialLabel}</button>
          </div>}
        </div>
        <Story data={demo} failure={demoFailed} onRetry={onRetry} />
      </div>
    </section>
    <div className="overview-index">
      <section className="overview-experiments" aria-labelledby="experiments-heading">
        <h2 id="experiments-heading">Choose an experiment</h2>
        <ul className="experiment-list">
          {experiments.map(([key, description, Icon]) => <li key={key}>
            <button disabled={replayBusy} onClick={() => onOpen(key)}>
              <Icon size={20} aria-hidden="true" />
              <strong>{lessons[key].title}</strong>
              <span>{description}</span>
              <ArrowRight className="experiment-arrow" size={17} aria-hidden="true" />
            </button>
          </li>)}
        </ul>
      </section>
      <section className="overview-tools" aria-label="Other lab tools">
        <article>
          <h2><button onClick={onResearch}><FlaskConical size={18} aria-hidden="true" /> Research Lab <ArrowRight size={18} aria-hidden="true" /></button></h2>
          <p>Sweep quote parameters and test the best configuration on fresh seeds.</p>
        </article>
        <article>
          <h2><button onClick={onMarket}><Layers3 size={18} aria-hidden="true" /> Market Studio <ArrowRight size={18} aria-hidden="true" /></button></h2>
          <p>Build a synthetic tape and test the same quote rules under controlled shocks.</p>
        </article>
      </section>
    </div>
  </div>
}

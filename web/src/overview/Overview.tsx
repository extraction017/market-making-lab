import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { format, lessons, price, time, type Comparison, type Scenario } from '../model'
import { ReferencePreview } from './ReferencePreview'
import './overview.css'

const demoEvent = 8
const fillPauseMs = 820
const experiments = [
  ['ADVERSE', 'A buyer trades just before the price rises.'],
  ['QUEUE', 'A one-tick improvement changes who fills first.'],
  ['INVENTORY', 'Repeated buys build a position as the price moves.'],
  ['LATENCY', 'An old quote gets hit while its replacement is in flight.'],
] as const

function Story({ data, animate }: { data: Comparison | null; animate: boolean }) {
  const [autoStart] = useState(() => animate && !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [clock, setClock] = useState<number | null>(autoStart ? 0 : null)
  const [playing, setPlaying] = useState(false)
  const clockRef = useRef(clock)
  const story = useRef<HTMLElement>(null)
  const interacted = useRef(false)
  const step = data?.tickMs ?? 250
  const fillTime = demoEvent * step
  const endTime = fillTime + (data?.markoutMs ?? 2000) + fillPauseMs
  const elapsed = clock ?? fillTime + fillPauseMs
  const position = elapsed < fillTime ? elapsed / step : Math.max(demoEvent, (elapsed - fillPauseMs) / step)
  const tick = Math.floor(position)
  const fill = data?.baseline.fills.find(item => item.tick === demoEvent)
  const last = (endTime - fillPauseMs) / step
  const ready = Boolean(fill)
  const event = data?.baseline.points[demoEvent]
  const variant = data?.variant.points[demoEvent]
  const current = data?.baseline.points[tick]
  const filled = tick >= demoEvent
  const finished = tick >= last
  const atFill = tick === demoEvent
  const pulse = elapsed >= fillTime && elapsed < fillTime + fillPauseMs ? (elapsed - fillTime) / fillPauseMs : null
  const result = finished ? fill?.markout ?? null
    : filled && fill && current ? (fill.side === 'BUY' ? 1 : -1) * (current.reference - fill.price) : null

  function moveTo(next: number) {
    clockRef.current = next
    setClock(next)
  }

  useEffect(() => {
    const element = story.current
    if (!autoStart || !ready || !element || interacted.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || interacted.current || document.hidden) return
      interacted.current = true
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) moveTo(fillTime + fillPauseMs)
      else setPlaying(true)
      observer.disconnect()
    }, { threshold: .35 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [autoStart, fillTime, ready])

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
    interacted.current = true
    setPlaying(false)
    moveTo(next * step + (next >= demoEvent ? fillPauseMs : 0))
  }

  function toggle() {
    interacted.current = true
    if (!playing && (finished || clockRef.current === null)) moveTo(0)
    setPlaying(!playing)
  }

  return <section ref={story} className="story" aria-labelledby="story-heading">
    <header className="story-header">
      <h2 id="story-heading">Adverse selection</h2>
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
      {data && fill ? <ReferencePreview points={data.baseline.points} position={position} pulse={pulse}
        tickMs={step} endTick={last} eventTick={demoEvent} fillPrice={fill.price} />
        : <div className="story-await" role="status">Waiting for the example tape</div>}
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
      <div className="story-number">
        <strong>{format(result, 0, true)}</strong>
        <span>{finished ? 'ticks after 2 seconds' : atFill ? 'ticks at execution' : 'ticks vs. fill'}</span>
      </div>
      <div className="story-reading">
        <p>{finished ? 'The reference rises above the sale price. The fill has a negative markout.'
          : filled ? 'The buyer reaches the baseline ask. The variant’s ask is beyond the buyer’s limit.'
            : 'Both market makers quote against the same reference.'}</p>
        {current && <p className="story-instant">Reference {price(current.reference)}</p>}
      </div>
    </div>
    {event && variant && <div className="story-order">
      <span>Baseline <strong>{filled ? event.sweep.makerFilled + ' sold' : '—'}</strong></span>
      <span>Variant <strong>{filled ? variant.sweep.makerFilled + ' sold' : '—'}</strong></span>
      <span>Seed {data?.seed}</span>
    </div>}
  </section>
}

export function Overview({ animate, demo, replayBusy, onOpen, onResearch, onMarket }: {
  animate: boolean
  demo: Comparison | null
  replayBusy: boolean
  onOpen: (scenario: Scenario, anchor?: number) => void
  onResearch: () => void
  onMarket: () => void
}) {
  return <div className="overview">
    <section className={animate ? 'intro intro-boot' : 'intro'} aria-labelledby="intro-heading">
      <div className="intro-inner">
        <div className="intro-text">
          <h1 id="intro-heading"><span><b>Market</b></span> <span><b>Making Lab</b></span></h1>
          <p>Run two market makers on the same tape. Compare their fills, then see what those trades are worth seconds later.</p>
          <button className="overview-primary" disabled={replayBusy} onClick={() => onOpen('ADVERSE', demoEvent)}>
            Inspect the example fill <ArrowRight size={19} />
          </button>
        </div>
        <Story data={demo} animate={animate} />
      </div>
    </section>
    <div className="overview-index">
      <section className="overview-experiments" aria-labelledby="experiments-heading">
        <h2 id="experiments-heading">Experiments</h2>
        <ul className="experiment-list">
          {experiments.map(([key, description]) => <li key={key}>
            <button disabled={replayBusy} onClick={() => onOpen(key)}>
              <strong>{lessons[key].title}</strong>
              <span>{description}</span>
              <ArrowRight size={19} aria-hidden="true" />
            </button>
          </li>)}
        </ul>
      </section>
      <section className="overview-tools" aria-label="Other lab tools">
        <article>
          <h2><button onClick={onResearch}>Research Lab <ArrowRight size={19} aria-hidden="true" /></button></h2>
          <p>Sweep quote parameters and test the best configuration on fresh seeds.</p>
        </article>
        <article>
          <h2><button onClick={onMarket}>Market Studio <ArrowRight size={19} aria-hidden="true" /></button></h2>
          <p>Build a synthetic tape and test the same quote rules under controlled shocks.</p>
        </article>
      </section>
    </div>
  </div>
}

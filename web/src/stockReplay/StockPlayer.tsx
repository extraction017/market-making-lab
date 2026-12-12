import { ArrowLeft, ArrowRight, CalendarClock, Crosshair, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { useState } from 'react'
import { speeds } from './clock'
import { StockBacktest } from './StockBacktest'
import { StockChart } from './StockChart'
import {
  clockText, eventTime, hour, minute, newYorkDate, otherTradeKind, quantity, quoteKind, second, usd, validQuote,
  type StockEvent, type StockTape,
} from './tape'
import { useReplayClock, type ReplayClock } from './useReplayClock'

const jumps = [
  { label: '1 min', duration: minute },
  { label: '5 min', duration: 5 * minute },
  { label: '15 min', duration: 15 * minute },
  { label: '30 min', duration: 30 * minute },
  { label: '1 hour', duration: hour },
  { label: '4 hours', duration: 4 * hour },
  { label: '1 day (24 h)', duration: 24 * hour },
  { label: '2 days (48 h)', duration: 48 * hour },
]

function Playback({ tape, replay }: { tape: StockTape; replay: ReplayClock }) {
  const [amount, setAmount] = useState(jumps[1].duration)
  const { cursor, playing, speed, skipClosed } = replay
  const session = tape.sessionAt(cursor.stamp)
  const sessionNumber = session ? tape.header.sessions.indexOf(session) + 1 : null
  const atStart = cursor.stamp <= tape.start
  const atEnd = cursor.stamp >= tape.end

  return <section className="stock-transport" aria-label="Stock replay controls">
    <div className="stock-clock">
      <div>
        <p>{sessionNumber ? 'Session ' + sessionNumber + ' of ' + tape.header.sessions.length : 'Between regular sessions'}</p>
        <strong>{newYorkDate(cursor.stamp)} <span>{clockText(cursor.stamp, true)} ET</span></strong>
      </div>
      <div className="stock-inline">
        <button className="secondary small" type="button" disabled={atStart} onClick={() => replay.seek(tape.start)}>
          <SkipBack size={14} /> First open
        </button>
        <button className="secondary small" type="button" onClick={() => replay.chooseEvent(tape.header.events - 1)}>
          <Crosshair size={14} /> Last recorded event
        </button>
      </div>
    </div>
    <input className="stock-timeline" type="range" min={tape.start / second} max={tape.end / second} step={0.001}
      value={cursor.stamp / second} aria-label="Stock replay timeline" aria-valuetext={newYorkDate(cursor.stamp) + ' ' + clockText(cursor.stamp, true) + ' ET'}
      onChange={event => replay.seek(Number(event.target.value) * second)} />
    <div className="stock-session-strip" aria-label="Trading sessions">
      {tape.header.sessions.map(item => <button key={item.date} className="secondary small" type="button"
        aria-pressed={session?.date === item.date} onClick={() => replay.seek(item.open)}>
        {item.date.slice(5)} <span>open</span>
      </button>)}
    </div>
    <div className="stock-transport-actions">
      <div className="stock-inline">
        <button className="play-btn stock-play" type="button" onClick={replay.toggle} aria-label={playing ? 'Pause stock replay' : 'Play stock replay'}>
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button className="icon-btn stock-step" type="button" aria-label="Previous market event"
          disabled={cursor.index < 0 || (cursor.index === 0 && tape.stamp(0) >= cursor.stamp)} onClick={() => replay.step(-1)}><ArrowLeft size={16} /></button>
        <button className="icon-btn stock-step" type="button" aria-label="Next market event"
          disabled={cursor.index >= tape.header.events - 1} onClick={() => replay.step(1)}><ArrowRight size={16} /></button>
        <label className="stock-control"><span>Speed</span>
          <select aria-label="Stock replay speed" value={speed} onChange={event => replay.setSpeed(Number(event.target.value))}>
            {speeds.map(item => <option key={item} value={item}>{item}×{item === 1 ? ' · Market time' : ''}</option>)}
          </select>
        </label>
      </div>
      <div className="stock-inline">
        <button className="secondary small" type="button" disabled={atStart} aria-label="Back by selected interval" onClick={() => replay.jump(-amount)}>
          <ArrowLeft size={14} /> Back
        </button>
        <label className="stock-control"><span>Jump by</span>
          <select value={amount} aria-label="Jump amount" onChange={event => setAmount(Number(event.target.value))}>
            {jumps.map(jump => <option key={jump.duration} value={jump.duration}>{jump.label}</option>)}
          </select>
        </label>
        <button className="secondary small" type="button" disabled={atEnd} aria-label="Forward by selected interval" onClick={() => replay.jump(amount)}>
          Forward <ArrowRight size={14} />
        </button>
      </div>
      <div className="stock-inline stock-sessions-nav">
        <button className="secondary small" type="button" disabled={atStart || sessionNumber === 1}
          onClick={() => replay.jumpSession(-1)}><SkipBack size={14} /> Previous session</button>
        <button className="secondary small" type="button" disabled={atEnd || sessionNumber === tape.header.sessions.length}
          onClick={() => replay.jumpSession(1)}>Next session <SkipForward size={14} /></button>
        <label className="stock-check"><input type="checkbox" checked={skipClosed}
          onChange={event => replay.setSkipClosed(event.target.checked)} /> Skip closed hours</label>
      </div>
    </div>
    {speed < 1 && <p className="stock-note">At {speed}×, one market second takes {1 / speed} wall-clock seconds.</p>}
  </section>
}

function Snapshot({ tape, replay }: { tape: StockTape; replay: ReplayClock }) {
  const current = tape.sessionAt(replay.cursor.stamp)
  const quote = current ? tape.quoteAt(replay.cursor.index, current.open) : null
  const trade = current ? tape.tradeAt(replay.cursor.index, current.open) : null
  const usable = validQuote(quote)
  return <dl className="stock-snapshot">
    <div><dt>Best bid</dt><dd>{usd(quote?.price || null)}
      <span>{quote?.size ? quantity(quote.size) + ' ' + tape.header.quoteSizeUnit : '—'}</span></dd></div>
    <div><dt>Best ask</dt><dd>{usd(quote?.ask || null)}
      <span>{quote?.askSize ? quantity(quote.askSize) + ' ' + tape.header.quoteSizeUnit : '—'}</span></dd></div>
    <div><dt>Spread</dt><dd>{usd(usable ? quote.ask - quote.price : null)}
      <span>{usable ? 'Valid two-sided quote' : current ? 'Awaiting two-sided quote' : 'Regular session closed'}</span></dd></div>
    <div><dt>Last trade</dt><dd>{usd(trade?.price || null)}
      <span>{trade ? quantity(trade.size) + ' shares' : '—'}</span></dd></div>
  </dl>
}

function EventName({ event }: { event: StockEvent }) {
  return event.kind === quoteKind ? 'Quote' : event.kind === otherTradeKind ? 'Other print' : 'Regular print'
}

function EventTape({ tape, replay }: { tape: StockTape; replay: ReplayClock }) {
  const index = replay.cursor.index
  const start = Math.max(0, index - 8)
  const rows = Array.from({ length: Math.max(0, index - start + 1) }, (_, offset) => {
    const ordinal = index - offset
    return { ordinal, event: tape.event(ordinal) }
  })
  return <section className="stock-event-tape">
    <div className="stock-section-heading">
      <h3>Recorded market events</h3>
      <span className="stock-meta">{index >= 0 ? quantity(index + 1) : 0} / {quantity(tape.header.events)} events</span>
    </div>
    <div className="table-scroll stock-events">
      <table>
        <thead><tr><th scope="col">Timestamp ET</th><th scope="col">Event</th><th scope="col">Trade / bid</th><th scope="col">Ask</th><th scope="col">Reported size</th></tr></thead>
        <tbody>
          {rows.map(({ ordinal, event }) => <tr key={ordinal} className={index === ordinal ? 'active-fill' : ''}>
            <td><button className="inspect" type="button" onClick={() => replay.chooseEvent(ordinal)}>
              {newYorkDate(event.stamp).slice(5)} {eventTime(event.stamp)}
            </button></td>
            <td><EventName event={event} /></td>
            <td>{usd(event.price || null)}</td><td>{usd(event.ask || null)}</td>
            <td>{event.kind === quoteKind ? quantity(event.size) + ' × ' + quantity(event.askSize) + ' ' + tape.header.quoteSizeUnit
              : quantity(event.size) + ' shares'}</td>
          </tr>)}
          {!rows.length && <tr><td className="empty-table" colSpan={5}>Step to the first recorded event or start playback.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>
}

export function StockPlayer({ tape, file, active }: { tape: StockTape; file: Blob; active: boolean }) {
  const replay = useReplayClock(tape, active)
  const [view, setView] = useState<'events' | 'comparison'>('events')
  return <div className="column">
    <section className="panel featured-panel stock-player" aria-labelledby="stock-player-heading">
      <div className="panel-heading">
        <div><h2 id="stock-player-heading">{tape.header.symbol} · Market tape</h2>
          <p className="stock-meta">{tape.header.startDate} – {tape.header.endDate} · Regular US sessions</p>
          {tape.header.source === 'ALPACA' && <p className="stock-meta">Loaded through {newYorkDate(tape.end)} {clockText(tape.end)} ET</p>}
        </div>
        <span className="stock-source-chip"><CalendarClock size={14} /> {tape.header.source === 'DEMO' ? 'Synthetic demo' : 'Historical · ' + tape.header.feed.replace('_', ' ')}</span>
      </div>
      <div className="stock-player-body">
        <Snapshot tape={tape} replay={replay} />
        <Playback tape={tape} replay={replay} />
        <StockChart tape={tape} cursor={replay.cursor} onSeek={replay.seek} />
      </div>
    </section>
    <div className="stock-evidence">
      <div className="section-switch" role="group" aria-label="Stock replay evidence">
        <button type="button" aria-pressed={view === 'events'} onClick={() => setView('events')}>Event tape</button>
        <button type="button" aria-pressed={view === 'comparison'} onClick={() => setView('comparison')}>Paired comparison</button>
      </div>
      <div hidden={view !== 'events'}><EventTape tape={tape} replay={replay} /></div>
      <div hidden={view !== 'comparison'}>
        <StockBacktest tape={tape} file={file} cursor={replay.cursor} onChoose={replay.chooseEvent} />
      </div>
    </div>
  </div>
}

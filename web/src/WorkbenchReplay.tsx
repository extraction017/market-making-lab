import { ArrowDown, ArrowLeft, ArrowRight, Pause, Play, RotateCcw } from 'lucide-react'
import { type KeyboardEvent, type RefObject } from 'react'
import { Chart } from './Chart'
import { RegimeReplay } from './market/RegimeReplay'
import { Depth, MetricsStrip, RunLabel, type SelectedFill } from './Panels'
import { format, price, time, type Comparison, type Mode, type RunKey } from './model'

const modes: { key: Mode; label: string }[] = [
  { key: 'pnl', label: 'P&L' }, { key: 'reference', label: 'Reference' }, { key: 'inventory', label: 'Inventory' },
]

export function WorkbenchReplay({ data, tick, mode, onMode, active, onActive, selected, playing, speed,
  onSeek, onToggle, onSpeed, onCompareFill, panelRef }: {
  data: Comparison
  tick: number
  mode: Mode
  onMode: (mode: Mode) => void
  active: RunKey
  onActive: (run: RunKey) => void
  selected: SelectedFill | null
  playing: boolean
  speed: number
  onSeek: (tick: number) => void
  onToggle: () => void
  onSpeed: (speed: number) => void
  onCompareFill?: () => void
  panelRef: RefObject<HTMLElement | null>
}) {
  const maxTick = data.baseline.points.length - 1
  const a = data.baseline.points[tick]
  const b = data.variant.points[tick]

  function shortcuts(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof Element && event.target.closest('button, input, select, a, summary, textarea'))) return
    switch (event.key) {
      case ' ': if (!event.repeat) onToggle(); break
      case 'ArrowLeft': onSeek(tick - 1); break
      case 'ArrowRight': onSeek(tick + 1); break
      case 'Home': onSeek(0); break
      case 'End': onSeek(maxTick); break
      default: return
    }
    event.preventDefault()
  }

  return <section className="panel replay" ref={panelRef} tabIndex={0} aria-labelledby="session-heading"
    aria-describedby="replay-shortcuts" onKeyDown={shortcuts}>
    <header className="panel-heading replay-heading">
      <div>
        <h2 id="session-heading">Session replay</h2>
        <p className="chart-meta">Seed {data.seed} <span>·</span> {maxTick + 1} events</p>
      </div>
      <div className="replay-heading-actions">
        {onCompareFill && <button className="secondary small" onClick={onCompareFill}>
          Compare selected fill <ArrowDown size={14} />
        </button>}
        <div className="segmented" role="group" aria-label="Chart metric">
          {modes.map(option => <button key={option.key} aria-pressed={option.key === mode} onClick={() => onMode(option.key)}>{option.label}</button>)}
        </div>
      </div>
    </header>
    <MetricsStrip data={data} />
    <div className="replay-grid">
      <div className="replay-screen">
        <div className="chart-bar">
          <div className="legend">
            {mode === 'reference' ? <span className="baseline"><i /> Shared reference</span>
              : <><RunLabel run="baseline" /><RunLabel run="variant" /></>}
            {selected && <span className="chart-fill"><i /> Fill at {time(selected.fill.tick, data.tickMs)}</span>}
          </div>
          <span className="chart-reading" role="group" aria-label="Value at the replay cursor">
            {mode === 'reference' ? price(a.reference)
              : <><span className="baseline"><span className="sr-only">Baseline </span>{format(a[mode], mode === 'pnl' ? 1 : 0)}</span>
                <span className="variant"><span className="sr-only">Variant </span>{format(b[mode], mode === 'pnl' ? 1 : 0)}</span></>}
            {mode !== 'reference' && <span className="chart-unit">{mode === 'pnl' ? 'tick × unit' : 'units'}</span>}
          </span>
        </div>
        <Chart data={data} mode={mode} tick={tick} fill={selected?.fill} onSeek={onSeek} />
        <div className="player">
          <button className="play-btn" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={onToggle}>
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button className="icon-btn step" title="Previous event" aria-label="Previous event" onClick={() => onSeek(tick - 1)} disabled={tick === 0}><ArrowLeft size={15} /></button>
          <button className="icon-btn step" title="Next event" aria-label="Next event" onClick={() => onSeek(tick + 1)} disabled={tick === maxTick}><ArrowRight size={15} /></button>
          <input aria-label="Replay timeline" aria-valuetext={time(tick, data.tickMs)} type="range" min={0} max={maxTick}
            value={tick} onChange={event => onSeek(Number(event.target.value))} />
          <output aria-live="off">{time(tick, data.tickMs)}</output>
          <label className="speed">
            <span className="sr-only">Replay speed</span>
            <select value={speed} onChange={event => onSpeed(Number(event.target.value))}>
              {[0.5, 1, 2, 4, 8].map(option => <option key={option} value={option}>{option}×</option>)}
            </select>
          </label>
          <button className="icon-btn reset-replay" title="Go to start" aria-label="Go to start" onClick={() => onSeek(0)}><RotateCcw size={15} /></button>
        </div>
      </div>
      <Depth data={data} tick={tick} active={active} onActive={onActive} />
    </div>
    <RegimeReplay data={data} tick={tick} onSeek={onSeek} />
    <div className="replay-event">
      <span className="event-number">Event {tick} / {maxTick}</span>
      <span>{a.flowSize ? <><b className={a.aggressor === 'BUY' ? 'positive' : 'negative'}>{a.aggressor}</b> {a.flowSize} @ {price(a.sweep.limit)} limit</>
        : 'No aggressive order'}</span>
      {a.informed && <span className="informed-event">Informed flow</span>}
      <span className="keyboard-hint" id="replay-shortcuts"><kbd>Space</kbd> play <kbd>←</kbd> <kbd>→</kbd> step</span>
    </div>
  </section>
}

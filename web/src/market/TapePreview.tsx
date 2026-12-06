import { plotColors } from '../plotColors'
import { ArrowDownToLine, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { download } from '../api'
import { SeriesCanvas } from '../diagnostics/SeriesCanvas'
import { format, price, time } from '../model'
import { type MarketFrame, type Preview } from './model'
import { phaseColors, phaseLabels } from './program'

const modes = ['Reference', 'Signed flow', 'Background depth'] as const
type Mode = typeof modes[number]
type Filter = 'all' | 'orders' | 'informed' | 'refresh'
const pageSize = 12

function frameLimit(frame: MarketFrame) {
  return frame.reference + (frame.aggressor === 'BUY' ? frame.reach : -frame.reach)
}

function modelSeries(preview: Preview, mode: Mode) {
  const { frames } = preview
  const initial = frames[0].reference
  switch (mode) {
    case 'Reference': return [{ name: 'Reference move', color: plotColors.reference, values: frames.map(frame => frame.reference - initial) }]
    case 'Signed flow': return [
      { name: 'Order size', color: plotColors.ink, values: frames.map(frame => frame.size * (frame.aggressor === 'BUY' ? 1 : -1)) },
    ]
    case 'Background depth': return [
      { name: 'Input depth', color: plotColors.baseline, values: frames.map(frame => frame.liquidity.depth) },
      { name: 'Refresh event', color: plotColors.variant, values: frames.map(frame => frame.liquidity.refresh ? frame.liquidity.depth : null) },
    ]
  }
}

function FrameTable({ preview, cursor, onSeek }: { preview: Preview; cursor: number; onSeek: (tick: number) => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(0)
  const rows = useMemo(() => preview.frames.filter(frame => {
    switch (filter) {
      case 'orders': return frame.size > 0
      case 'informed': return frame.size > 0 && frame.informed
      case 'refresh': return frame.liquidity.refresh
      default: return true
    }
  }), [filter, preview])
  const maxPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1)
  const start = Math.min(page, maxPage) * pageSize

  function showCursor() {
    const index = rows.findIndex(frame => frame.tick === cursor)
    if (index >= 0) setPage(Math.floor(index / pageSize))
    else {
      setFilter('all')
      setPage(Math.floor(cursor / pageSize))
    }
  }

  return <section className="market-events" aria-labelledby="market-events-heading">
    <div className="market-section-head">
      <h3 id="market-events-heading">Tape events</h3>
      <div className="market-inline">
        <label><span className="sr-only">Filter tape events</span><select value={filter} onChange={event => {
          setFilter(event.target.value as Filter)
          setPage(0)
        }}>
          <option value="all">All events</option><option value="orders">Orders only</option>
          <option value="informed">Informed orders</option><option value="refresh">Refresh events</option>
        </select></label>
        <button className="secondary small" onClick={showCursor}>Show selected event</button>
      </div>
    </div>
    <div className="table-scroll market-event-table">
      <table>
        <thead><tr><th scope="col">Event</th><th scope="col">Time</th><th scope="col">Reference</th><th scope="col">Incoming</th>
          <th scope="col">Limit</th><th scope="col">Flow tag</th><th scope="col">Refresh</th></tr></thead>
        <tbody>
          {rows.slice(start, start + pageSize).map(frame => <tr key={frame.tick} className={cursor === frame.tick ? 'active-fill' : ''}>
            <td><button className="inspect" aria-pressed={cursor === frame.tick} onClick={() => onSeek(frame.tick)}>{frame.tick}</button></td>
            <td>{time(frame.tick, preview.tickMs)}</td><td>{price(frame.reference)}</td>
            <td>{frame.size ? frame.aggressor + ' ' + frame.size : '—'}</td>
            <td>{frame.size ? price(frameLimit(frame)) : '—'}</td>
            <td>{frame.informed && frame.size ? 'Informed' : '—'}</td><td>{frame.liquidity.refresh ? 'Yes' : '—'}</td>
          </tr>)}
          {!rows.length && <tr><td className="empty-table" colSpan={7}>No tape events match this filter.</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="market-pagination">
      <span>{rows.length ? (start + 1) + '–' + Math.min(rows.length, start + pageSize) + ' of ' + rows.length : '0 events'}</span>
      <button className="icon-btn" type="button" aria-label="Previous event page" disabled={start === 0} onClick={() => setPage(current => Math.max(0, current - 1))}><ChevronLeft size={16} /></button>
      <button className="icon-btn" type="button" aria-label="Next event page" disabled={start / pageSize >= maxPage} onClick={() => setPage(current => Math.min(maxPage, current + 1))}><ChevronRight size={16} /></button>
    </div>
  </section>
}

export function TapePreview({ data, stale, onReplay, replayBusy }: {
  data: Preview
  stale: boolean
  onReplay: (tick: number) => void
  replayBusy: boolean
}) {
  const [mode, setMode] = useState<Mode>('Reference')
  const [tick, setTick] = useState(0)
  const frame = data.frames[tick]
  const segment = data.segments[frame.regime]
  const seedSeries = modelSeries(data, mode)
  const ticks = data.frames.map(item => item.tick)
  const labelStep = Math.max(20, Math.round(ticks.length / 5 / 4) * 4)
  const xLabels = ticks.map((item, index) => index % labelStep === 0 || index === ticks.length - 1 ? time(item, data.tickMs) : '')

  return <section className="panel featured-panel tape-preview" aria-labelledby="market-preview-heading">
    <div className="panel-heading">
      <h2 id="market-preview-heading">Synthetic tape preview</h2>
      <button className="secondary small" onClick={() => download('market-tape-' + data.seed + '.json', JSON.stringify(data, null, 2))}>
        <ArrowDownToLine size={14} /> Export tape
      </button>
    </div>
    <div className="market-preview-body">
      <div className="market-section-head">
        <div><p className="market-meta">Seed {data.seed} · {data.frames.length} events{stale && ' · Earlier program'}</p>
          <h3>{mode === 'Reference' ? 'Reference change' : mode} <small>{mode === 'Reference' ? 'ticks from start' : 'units'}</small></h3></div>
        <div className="segmented" role="group" aria-label="Tape chart">
          {modes.map(item => <button key={item} aria-pressed={item === mode} onClick={() => setMode(item)}>{item}</button>)}
        </div>
      </div>
      <div className="market-regime-track" role="group" aria-label="Jump to tape phase">
        {data.segments.map(item => {
          const phase = data.program.phases[item.index]
          return <button key={item.index} style={{ flexGrow: phase.steps, borderColor: phaseColors[phase.kind] }}
            title={phaseLabels[phase.kind] + ' · ' + time(item.start, data.tickMs)}
            aria-label={phaseLabels[phase.kind] + ' starts at event ' + item.start}
            aria-pressed={frame.regime === item.index} onClick={() => setTick(item.start)}>
            {phaseLabels[phase.kind]}
          </button>
        })}
      </div>
      <SeriesCanvas series={seedSeries} xValues={ticks} xLabels={xLabels} active={tick} onChange={setTick}
        label={mode + ' over the synthetic tape'} />
      <div className="audit-timeline"><label htmlFor="market-preview-event">Tape event</label>
        <input id="market-preview-event" type="range" min={0} max={ticks.length - 1} value={tick} onChange={event => setTick(Number(event.target.value))} />
        <output>{time(tick, data.tickMs)}</output>
      </div>
      <div className="market-event-focus">
        <div><strong>Event {tick} · {phaseLabels[data.program.phases[frame.regime].kind]}</strong>
          <p>Reference {price(frame.reference)} · {frame.size ? frame.aggressor.toLowerCase() + ' ' + frame.size + ' at limit ' + price(frameLimit(frame)) : 'No incoming order'}
            {' '}· {frame.liquidity.refresh ? 'Background refresh' : 'Existing background remains'}</p>
        </div>
        <button className="secondary small" disabled={replayBusy} onClick={() => onReplay(tick)}>Replay event <ArrowRight size={14} /></button>
      </div>
      <dl className="market-phase-metrics">
        <div><dt>Phase reference change</dt><dd>{format(segment.closingReference - segment.openingReference, 0, true)} ticks</dd></div>
        <div><dt>Buy quantity share</dt><dd>{segment.incomingUnits ? format(100 * segment.buyUnits / segment.incomingUnits, 1) + '%' : '—'}</dd></div>
        <div><dt>Informed flow units</dt><dd>{segment.informedUnits}</dd></div>
        <div><dt>Background refreshes</dt><dd>{segment.refreshes}</dd></div>
      </dl>
      <FrameTable preview={data} cursor={tick} onSeek={setTick} />
    </div>
  </section>
}

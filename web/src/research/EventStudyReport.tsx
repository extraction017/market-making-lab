import { ArrowDownToLine, ArrowRight, ChartNoAxesCombined, Clock3, Focus } from 'lucide-react'
import { useState } from 'react'
import { download } from '../api'
import { SeriesCanvas } from '../diagnostics/SeriesCanvas'
import { format, price, time, type Setup } from '../model'
import { exampleSetup, triggers, type EventReport, type Example } from './eventModel'

type View = 'P&L' | 'Inventory' | 'Reference'
const views: View[] = ['P&L', 'Inventory', 'Reference']

function offsetLabel(offset: number, tickMs: number, precision = 2) {
  return offset === 0 ? 'Event' : format(offset * tickMs / 1000, precision, true) + ' s'
}

function EventTimeline({ report }: { report: EventReport }) {
  const [view, setView] = useState<View>('P&L')
  const [index, setIndex] = useState(report.design.lookback + report.design.horizon)
  const { estimates } = report
  const ticks = estimates.map(item => item.offset)
  const labels = ticks.map((offset, index) => index % 4 === 0 || !offset || index === ticks.length - 1
    ? offsetLabel(offset, report.tickMs, 1) : '')
  const estimate = estimates[index]
  const series = view === 'Reference'
    ? [{ name: 'Mean reference move', color: '#d7ec9c', values: estimates.map(item => item.meanReferenceMove) }]
    : [
      { name: 'Baseline', color: '#b7a3ff', values: estimates.map(item => view === 'P&L' ? item.meanBaselinePnl : item.meanBaselineInventory) },
      { name: 'Variant', color: '#68dbb8', values: estimates.map(item => view === 'P&L' ? item.meanVariantPnl : item.meanVariantInventory) },
    ]

  return <section className="panel event-timeline" aria-labelledby="event-path-heading">
    <div className="panel-heading">
      <h2 id="event-path-heading"><ChartNoAxesCombined size={17} /> Mean event path</h2>
      <div className="segmented" role="group" aria-label="Event study outcome">
        {views.map(item => <button key={item} aria-pressed={item === view} onClick={() => setView(item)}>{item}</button>)}
      </div>
    </div>
    <div className="attribution-body">
      <p className="research-note">{view === 'P&L' ? 'P&L change from immediately before the event · tick × unit'
        : view === 'Inventory' ? 'Signed inventory · units'
          : (report.design.signed ? 'Direction-aligned' : 'Raw') + ' reference move from the event · ticks'}</p>
      <div className="account-legend">
        {series.map(item => <span key={item.name}><i style={{ backgroundColor: item.color }} />{item.name}</span>)}
      </div>
      <SeriesCanvas series={series} xValues={ticks} xLabels={labels} active={index} onChange={setIndex}
        label={view + ' around selected market events'} />
      <div className="audit-timeline">
        <label htmlFor="study-offset">Event window</label>
        <input id="study-offset" type="range" min={0} max={ticks.length - 1} value={index} onChange={event => setIndex(Number(event.target.value))} />
        <output>{offsetLabel(estimate.offset, report.tickMs)}</output>
      </div>
      <dl className="report-stats combination-outcome">
        {series.map(item => <div key={item.name}><dt>{item.name}</dt><dd>{format(item.values[index], 2, true)}</dd></div>)}
        {view === 'P&L' && <>
          <div><dt>Paired difference</dt><dd>{format(estimate.pnlDelta?.mean ?? null, 2, true)}</dd></div>
          <div><dt>95% interval</dt><dd>{estimate.interval ? format(estimate.interval.low, 1, true) + ' to ' + format(estimate.interval.high, 1, true) : '—'}</dd></div>
        </>}
      </dl>
      <p className="research-note">Every contributing seed has the same weight. Intervals resample seeds after averaging the eligible events within each seed.</p>
    </div>
  </section>
}

type Sort = 'time' | 'gap' | 'move'
const chunk = 14

function EventEvidence({ report, onReplay, replayBusy }: {
  report: EventReport
  onReplay: (setup: Setup, tick: number) => void
  replayBusy: boolean
}) {
  const [seed, setSeed] = useState(-1)
  const [sort, setSort] = useState<Sort>('time')
  const [shown, setShown] = useState(chunk)
  const [selected, setSelected] = useState(report.examples[0])
  const matches = report.examples.filter(item => seed < 0 || item.seed === seed)
  const rows = sort === 'time' ? matches : [...matches].sort((a, b) => sort === 'gap'
    ? (a.variantPnl - a.baselinePnl) - (b.variantPnl - b.baselinePnl) : Math.abs(b.referenceMove) - Math.abs(a.referenceMove))
  const relevant = matches.includes(selected) ? selected : matches[0]
  const unit = offsetLabel(report.design.horizon, report.tickMs)

  function eventCsv() {
    const header = 'seed,tick,direction,size,reference,baseline_fill,variant_fill,baseline_pnl,variant_pnl,reference_move'
    const entries = report.examples.map(item => [item.seed, item.tick, item.direction, item.size, item.reference,
      item.baselineFill, item.variantFill, item.baselinePnl, item.variantPnl, item.referenceMove].join(','))
    download('event-study-seed-' + report.design.firstSeed + '.csv', [header, ...entries].join('\n'), 'text/csv')
  }

  function replay(item: Example) {
    onReplay(exampleSetup(report, item), item.tick)
  }

  return <section className="panel event-evidence" aria-labelledby="event-evidence-heading">
    <div className="panel-heading">
      <h2 id="event-evidence-heading"><Focus size={17} /> Replay individual events</h2>
      <button className="secondary small" onClick={eventCsv}><ArrowDownToLine size={14} /> Export events</button>
    </div>
    <div className="attribution-body">
      <div className="diagnostic-options">
        <label>Seed <select value={seed} onChange={event => { setSeed(Number(event.target.value)); setShown(chunk) }}>
          <option value={-1}>All contributing seeds</option>
          {report.paths.map(path => <option key={path.seed} value={path.seed}>{path.seed} ({path.events})</option>)}
        </select></label>
        <label>Order by <select value={sort} onChange={event => { setSort(event.target.value as Sort); setShown(chunk) }}>
          <option value="time">Seed and time</option><option value="gap">Lowest P&L difference</option><option value="move">Largest absolute move</option>
        </select></label>
      </div>
      <div className="market-event-focus">
        <div><strong>Seed {relevant.seed} · Event {relevant.tick} · {time(relevant.tick, report.tickMs)}</strong>
          <p>Reference {price(relevant.reference)} · Fills {relevant.baselineFill} vs {relevant.variantFill}
            {' '}· P&L difference at {unit} {format(relevant.variantPnl - relevant.baselinePnl, 2, true)}</p></div>
        <button className="secondary small" disabled={replayBusy} onClick={() => replay(relevant)}>Replay this event <ArrowRight size={14} /></button>
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Seed</th><th scope="col">Event</th><th scope="col">Incoming units</th>
            <th scope="col">Baseline fill</th><th scope="col">Variant fill</th>
            <th scope="col">P&L difference at {unit}</th><th scope="col">Reference move at {unit}</th>
          </tr></thead>
          <tbody>{rows.slice(0, shown).map(item => <tr key={item.seed + '-' + item.tick} className={item === relevant ? 'active-fill' : ''}>
            <td>{item.seed}</td><td><button className="inspect" aria-pressed={item === relevant} onClick={() => setSelected(item)}>{item.tick}</button></td>
            <td>{item.size}</td><td>{item.baselineFill}</td><td>{item.variantFill}</td>
            <td>{format(item.variantPnl - item.baselinePnl, 2, true)}</td><td>{format(item.referenceMove, 0, true)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {shown < rows.length && <button className="secondary small" onClick={() => setShown(size => size + chunk)}>Show more events</button>}
    </div>
  </section>
}

export function EventStudyReport({ report, onReplay, replayBusy }: {
  report: EventReport
  onReplay: (setup: Setup, tick: number) => void
  replayBusy: boolean
}) {
  return <div className="column">
    <section className="panel event-sample" aria-labelledby="study-sample-heading">
      <div className="panel-heading"><h2 id="study-sample-heading"><Clock3 size={17} /> Event sample</h2>
        <button className="secondary small" onClick={() => download('market-event-study-' + report.design.firstSeed + '.json', JSON.stringify(report, null, 2))}>
          <ArrowDownToLine size={14} /> Export study
        </button>
      </div>
      <div className="attribution-body">
        <strong>{triggers[report.design.trigger]}</strong>
        <dl className="report-stats combination-outcome">
          <div><dt>Matched triggers</dt><dd>{report.matched}</dd></div>
          <div><dt>Outside full window</dt><dd>{report.clipped}</dd></div>
          <div><dt>Overlapping windows</dt><dd>{report.overlapped}</dd></div>
          <div><dt>Analyzed events</dt><dd>{report.used} across {report.paths.length} seeds</dd></div>
        </dl>
        <p className="research-note">The engine keeps the first eligible trigger when windows would overlap. Event selection uses the market tape at the trigger time.</p>
      </div>
    </section>
    {report.used > 0 ? <>
      <EventTimeline report={report} />
      <EventEvidence report={report} onReplay={onReplay} replayBusy={replayBusy} />
    </> : <section className="panel research-empty"><Focus size={24} /><h2>No full event windows.</h2>
      <p>Choose another trigger, lower its minimum or shorten the event window.</p></section>}
  </div>
}

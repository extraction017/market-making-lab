import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, CircleHelp, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { PolicyFields } from './diagnostics/PolicyFields'
import { RunLabel } from './RunLabel'
import {
  format, halfSpreadSetting, lessons, price, scenarioIds, time, winner,
  type Comparison, type Config, type Fill, type RunKey, type Scenario, type Setup,
} from './model'

export { RunLabel }

const settings = [
  halfSpreadSetting,
  { key: 'latencyMs', label: 'Quote latency', unit: 'ms', min: 0, max: 2000, step: 250 },
  { key: 'skew', label: 'Inventory skew', unit: '', min: 0, max: 5, step: 1 },
  { key: 'feeBps', label: 'Maker fee', unit: 'bps', min: 0, max: 5, step: 1 },
] as const

export function Controls({ setup, onScenario, onChange, onRun, onReset, busy, dirty }: {
  setup: Setup
  onScenario: (scenario: Scenario) => void
  onChange: (setup: Setup) => void
  onRun: () => void
  onReset: () => void
  busy: boolean
  dirty: boolean
}) {
  const changeConfig = (run: 'a' | 'b', key: keyof Config, next: number) => {
    onChange({ ...setup, [run]: { ...setup[run], [key]: next } })
  }

  return <section className="panel settings">
    <div className="panel-heading">
      <h2>Experiment setup</h2>
      <button className="icon-btn" type="button" aria-label="Reset to experiment defaults" title="Reset setup" onClick={onReset}>
        <RotateCcw size={15} />
      </button>
    </div>
    <form onSubmit={event => { event.preventDefault(); onRun() }}>
      <div className="field experiment">
        <label htmlFor="experiment">Experiment</label>
        <span className="select-wrap">
          <select id="experiment" value={setup.scenario} onChange={event => onScenario(event.target.value as Scenario)}>
            {scenarioIds.map(key => <option value={key} key={key}>{lessons[key].title}</option>)}
          </select>
          <ChevronDown size={15} />
        </span>
      </div>
      <label className="field seed">
        <span>Market seed</span>
        <input type="number" min={0} max={999999999} required value={Number.isNaN(setup.seed) ? '' : setup.seed}
          onChange={event => onChange({ ...setup, seed: event.target.valueAsNumber })} />
      </label>

      <div className="config-grid">
        <span />
        <RunLabel run="baseline" />
        <RunLabel run="variant" />
        {settings.map(({ key, label, unit, min, max, step }) => <div className="config-row" key={key}>
          <div className="config-title">{label}{unit && <small>{unit}</small>}</div>
          {(['a', 'b'] as const).map(run => <input
            key={run} type="number" min={min} max={max} step={step} required
            aria-label={(run === 'a' ? 'Baseline ' : 'Variant ') + label}
            value={Number.isNaN(setup[run][key]) ? '' : setup[run][key]}
            onChange={event => changeConfig(run, key, event.target.valueAsNumber)}
          />)}
        </div>)}
      </div>
      <PolicyFields setup={setup} onChange={onChange} />
      <button className="primary run-btn" disabled={busy}>{busy ? 'Running…' : 'Run comparison'} <ArrowRight size={16} /></button>
      {dirty && <p className="pending" role="status">Settings changed. Run to update results.</p>}
    </form>
  </section>
}

export function Lesson({ scenario, data, prediction, onPredict, reveal }: {
  scenario: Scenario
  data: Comparison | null
  prediction: RunKey | null
  onPredict: (prediction: RunKey) => void
  reveal: boolean
}) {
  const lesson = lessons[scenario]
  const result = reveal && data?.scenario === scenario ? winner(data) : null

  return <section className="panel lesson">
    <div className="panel-heading"><h2>Lab notes</h2></div>
    <div className="lesson-content">
      <h3>{lesson.question}</h3>
      <p>{lesson.description}</p>
      <div className="prediction">
        <h4>Make a prediction</h4>
        <p>{lesson.prompt}</p>
        <div className="choices" aria-label="Your prediction">
          {(['baseline', 'variant'] as const).map(run => <button key={run} type="button"
            aria-pressed={prediction === run} className={prediction === run ? 'selected' : ''}
            onClick={() => onPredict(run)}><RunLabel run={run} /></button>)}
        </div>
        {prediction && <p className="prediction-result" role="status">{
          result === null ? 'Run the comparison to check your prediction.'
            : result === 'draw' ? 'Both runs tied on this metric.'
            : result === 'unavailable' ? 'There were too few eligible fills to compare markout.'
            : (result === prediction ? 'Prediction confirmed. ' : 'Different result this time. ') +
              (result === 'baseline' ? 'Baseline' : 'Variant') + ' led on this metric.'
        }</p>}
      </div>
      <div className="lesson-tip"><CircleHelp size={15} /><p>{lesson.measurement}</p></div>
    </div>
  </section>
}

export function MetricsStrip({ data }: { data: Comparison }) {
  const a = data.baseline.metrics
  const b = data.variant.metrics
  const metrics = [
    { label: 'Session P&L', unit: 'tick × unit', a: a.pnl, b: b.pnl, digits: 0, signed: true },
    { label: 'Closeout P&L', unit: 'tick × unit', a: data.baseline.closeout.pnl, b: data.variant.closeout.pnl, digits: 0, signed: true },
    { label: 'Filled volume', unit: 'units', a: a.volume, b: b.volume, digits: 0, signed: false },
    { label: '2 s markout', unit: 'ticks / unit', a: a.markout, b: b.markout, digits: 1, signed: true },
  ]
  return <div className="metrics">
    {metrics.map(metric => <div className="metric" key={metric.label}>
      <div className="metric-title">{metric.label} <span className="metric-unit">{metric.unit}</span></div>
      <div className="metric-values">
        <span className="baseline" title="Baseline"><i /><span className="sr-only">Baseline </span>{format(metric.a, metric.digits, metric.signed)}</span>
        <span className="variant" title="Variant"><i /><span className="sr-only">Variant </span>{format(metric.b, metric.digits, metric.signed)}</span>
      </div>
    </div>)}
  </div>
}

export function Depth({ data, tick, active, onActive }: {
  data: Comparison
  tick: number
  active: RunKey
  onActive: (key: RunKey) => void
}) {
  const point = data[active].points[tick]
  const levels = Math.max(1, ...point.asks.map(level => level.size), ...point.bids.map(level => level.size))
  return <section className="panel depth">
    <div className="panel-heading"><div><h2>Order book</h2><p className="depth-caption">After matching</p></div>
      <label className="select-wrap compact">
        <select aria-label="Displayed order book" value={active} onChange={event => onActive(event.target.value as RunKey)}>
          <option value="baseline">Baseline</option><option value="variant">Variant</option>
        </select>
        <ChevronDown size={13} />
      </label>
    </div>
    <div className="depth-grid">
      <div className="depth-head"><span>Bid size</span><span>Price</span><span>Ask size</span></div>
      {point.asks.slice(0, 4).reverse().map(level => <div key={level.price} className="depth-row ask">
        <span>{level.ownSize > 0 && <b title="Your resting quantity">{level.ownSize} own</b>}</span>
        <span>{price(level.price)}</span>
        <span className="depth-bar" style={{ backgroundSize: (level.size / levels * 100) + '% 100%' }}>{level.size}</span>
      </div>)}
      <div className="reference-row"><span>Reference</span><strong>{price(point.reference)}</strong><span>{time(tick, data.tickMs)}</span></div>
      {point.bids.slice(0, 4).map(level => <div key={level.price} className="depth-row bid">
        <span className="depth-bar" style={{ backgroundSize: (level.size / levels * 100) + '% 100%' }}>{level.size}</span>
        <span>{price(level.price)}</span>
        <span>{level.ownSize > 0 && <b title="Your resting quantity">{level.ownSize} own</b>}</span>
      </div>)}
    </div>
    <dl className="book-stats">
      <div><dt>Live bid</dt><dd>{price(point.quoteBid)}</dd></div>
      <div><dt>Live ask</dt><dd>{price(point.quoteAsk)}</dd></div>
      <div><dt>Bid queue ahead</dt><dd>{point.quoteBid === null ? '—' : point.bidAhead}</dd></div>
      <div><dt>Ask queue ahead</dt><dd>{point.quoteAsk === null ? '—' : point.askAhead}</dd></div>
    </dl>
    {point.flowSize > 0 && <div className="book-sweep">
      <h3>Sweep at this event</h3>
      <dl className="book-stats">
        <div><dt>Strategy filled</dt><dd>{point.sweep.makerFilled} units</dd></div>
        <div><dt>Unmatched</dt><dd>{point.trace.unmatched} units</dd></div>
      </dl>
    </div>}
  </section>
}

export interface SelectedFill {
  run: RunKey
  fill: Fill
}

export function Fills({ data, selected, active, onActive, onSelect, onSeek }: {
  data: Comparison
  selected: SelectedFill | null
  active: RunKey
  onActive: (run: RunKey) => void
  onSelect: (selection: SelectedFill) => void
  onSeek: (tick: number) => void
}) {
  const [sort, setSort] = useState<'time' | 'markout'>('time')
  const fills = [...data[active].fills]
  if (sort === 'markout') fills.sort((a, b) => (a.markout ?? Infinity) - (b.markout ?? Infinity))
  const fill = selected?.fill
  const guided = data.scenario === 'ADVERSE'
  const action = guided && active === 'baseline' ? 'Compare' : 'Inspect'

  return <section className="panel fills">
    <div className="panel-heading">
      <h2>Fill tape</h2>
      <div className="fill-actions">
        <label className="select-wrap compact">
          <select aria-label="Fills for run" value={active} onChange={event => onActive(event.target.value as RunKey)}>
            <option value="baseline">Baseline</option><option value="variant">Variant</option>
          </select><ChevronDown size={13} />
        </label>
        <label className="select-wrap compact">
          <select aria-label="Sort fills" value={sort} onChange={event => setSort(event.target.value as typeof sort)}>
            <option value="time">By time</option><option value="markout">Worst markout</option>
          </select><ChevronDown size={13} />
        </label>
      </div>
    </div>
    {selected && fill && !(guided && selected.run === 'baseline') && <div className="fill-detail">
      <div>
        <strong>{selected.run === 'baseline' ? 'Baseline' : 'Variant'} {fill.side.toLowerCase()} at {price(fill.price)}</strong>
        <p>Reference {price(fill.reference)} at execution{fill.futureReference !== null && ' → ' + price(fill.futureReference) + ' two seconds later'}. {fill.queueAheadBefore} units queued ahead at this price before the sweep. {fill.informed ? 'This flow arrived during an informed window.' : 'This fill came from ordinary flow.'}</p>
      </div>
      <div className="detail-actions">
        <button className="secondary small" onClick={() => onSeek(fill.tick)}>At fill</button>
        <button className="secondary small" disabled={fill.futureReference === null}
          onClick={() => onSeek(fill.tick + data.markoutMs / data.tickMs)}>+2 s</button>
      </div>
    </div>}
    <div className="table-scroll">
      <table>
        <thead><tr><th>Time</th><th>Side</th><th>Price</th><th>Size</th><th>2 s markout</th><th><span className="sr-only">{action}</span></th></tr></thead>
        <tbody>
          {fills.map(fill => <tr key={fill.tick + '-' + fill.orderId}
            className={selected?.run === active && selected.fill === fill ? 'active-fill' : ''}>
            <td>{time(fill.tick, data.tickMs)}</td>
            <td><span className={'side ' + fill.side.toLowerCase()}>{fill.side === 'BUY' ? <ArrowDown size={12} /> : <ArrowUp size={12} />}{fill.side}</span></td>
            <td>{price(fill.price)}</td><td>{fill.size}</td>
            <td className={fill.markout !== null && fill.markout < 0 ? 'negative' : 'positive'}>{format(fill.markout, 0, true)}</td>
            <td><button className="inspect" onClick={() => onSelect({ run: active, fill })}>{action}</button></td>
          </tr>)}
          {!fills.length && <tr><td colSpan={6} className="empty-table">This run had no fills. Try moving its quote closer to the reference.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>
}

import { plotColors } from '../plotColors'
import { MoveRight, Square } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { RunLabel } from '../RunLabel'
import type { RunKey } from '../model'
import { nextFill, policyFields, validPolicy, type PairedTrace, type Policy, type RunTrace } from './backtest'
import { type WorkerReply } from './backtest.worker'
import { SeriesCanvas } from '../diagnostics/SeriesCanvas'
import { eventTime, newYorkDate, quantity, usd, type StockTape } from './tape'
import { type ReplayPosition } from './clock'

const baselinePolicy: Policy = { halfSpread: 2, size: 4, latency: 0, cap: 40, fee: 0 }
const variantPolicy: Policy = { ...baselinePolicy, halfSpread: 5 }

function PolicyFields({ run, policy, disabled, update }: {
  run: RunKey
  policy: Policy
  disabled: boolean
  update: (next: Policy) => void
}) {
  return <fieldset className="stock-policy" disabled={disabled}>
    <legend><RunLabel run={run} /></legend>
    <div>{policyFields.map(field => <label key={field.key}>
      <span>{field.label} <small>{field.units}</small></span>
      <input type="number" aria-label={(run === 'baseline' ? 'Baseline ' : 'Variant ') + field.label}
        min={field.min} max={field.max} step={1} required value={Number.isNaN(policy[field.key]) ? '' : policy[field.key]}
        onChange={event => update({ ...policy, [field.key]: event.target.valueAsNumber })} />
    </label>)}</div>
  </fieldset>
}

function asEquity(run: RunTrace, index: number) {
  return index < 0 || !Number.isFinite(run.equity[index]) ? null : run.equity[index]
}

function ShowTrace({ tape, trace, cursor, onChoose }: {
  tape: StockTape
  trace: PairedTrace
  cursor: ReplayPosition
  onChoose: (index: number) => void
}) {
  const nextA = trace.baseline.fills.indices[nextFill(trace.baseline, cursor.index)] ?? Infinity
  const nextB = trace.variant.fills.indices[nextFill(trace.variant, cursor.index)] ?? Infinity
  const next = Math.min(nextA, nextB)
  const progress = Math.max(0, cursor.index)
  const end = tape.header.events - 1
  const sampled = Array.from({ length: 241 }, (_, index) => Math.round(end * index / 240))
  const stamps = sampled.map(index => tape.stamp(index))
  const labels = stamps.map((stamp, i) => i % 60 === 0 ? newYorkDate(stamp).slice(5) : '')
  const active = Math.round(progress * 240 / Math.max(1, end))
  const lines = [
    { name: 'Baseline', color: plotColors.baseline, values: sampled.map(index => index > cursor.index ? null : asEquity(trace.baseline, index)) },
    { name: 'Variant', color: plotColors.variant, values: sampled.map(index => index > cursor.index ? null : asEquity(trace.variant, index)) },
  ]
  const rows = (['baseline', 'variant'] as const).flatMap(run => {
    const fills = trace[run].fills
    const end = nextFill(trace[run], cursor.index)
    return Array.from({ length: Math.min(7, end) }, (_, offset) => {
      const position = end - offset - 1
      return { run, index: fills.indices[position], size: fills.sizes[position], price: fills.prices[position] / 100 }
    })
  }).sort((a, b) => b.index - a.index).slice(0, 8)
  // A browser clock between sessions should not show the previous day's expired orders as live.
  const session = tape.sessionAt(cursor.stamp)
  const sessionActive = session && cursor.index >= 0 && tape.stamp(cursor.index) >= session.open

  return <div className="stock-trace">
    <div className="stock-section-heading">
      <h3>Simulated state after the latest event</h3>
      <button className="secondary small" type="button" disabled={!Number.isFinite(next)} onClick={() => onChoose(next)}>
        Next hypothetical fill <MoveRight size={14} />
      </button>
    </div>
    <div className="stock-trace-pair">
      {(['baseline', 'variant'] as const).map(run => {
        const row = trace[run]
        const i = cursor.index
        const bid = sessionActive ? row.bids[i] / 100 : 0
        const ask = sessionActive ? row.asks[i] / 100 : 0
        return <dl key={run}><dt><RunLabel run={run} /></dt>
          <div><dt>Marked P&L</dt><dd>{usd(asEquity(row, i))}</dd></div>
          <div><dt>Inventory</dt><dd>{quantity(i < 0 ? 0 : row.inventory[i])} shares</dd></div>
          <div><dt>Hypothetical bid / ask</dt><dd>{usd(bid || null)} / {usd(ask || null)}</dd></div>
          <div><dt>Hypothetical fills so far</dt><dd>{quantity(nextFill(row, i))}</dd></div>
        </dl>
      })}
    </div>
    <SeriesCanvas series={lines} xValues={stamps} xLabels={labels} active={active} onChange={index => onChoose(sampled[index])}
      label="Sampled hypothetical P&L on the historical tape up to the replay cursor" />
    <div className="table-scroll stock-events">
      <table>
        <caption>Recent hypothetical fills</caption>
        <thead><tr><th scope="col">Timestamp ET</th><th scope="col">Run</th><th scope="col">Side</th><th scope="col">Price</th><th scope="col">Shares</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.run + '-' + row.index}>
            <td><button className="inspect" type="button" onClick={() => onChoose(row.index)}>
              {newYorkDate(tape.stamp(row.index)).slice(5)} {eventTime(tape.stamp(row.index))}
            </button></td>
            <td><RunLabel run={row.run} /></td>
            <td>{row.size > 0 ? 'Buy' : 'Sell'}</td><td>{usd(row.price)}</td><td>{quantity(Math.abs(row.size))}</td>
          </tr>)}
          {!rows.length && <tr><td className="empty-table" colSpan={5}>No hypothetical fills through this event.</td></tr>}
        </tbody>
      </table>
    </div>
  </div>
}

export function StockBacktest({ tape, file, cursor, onChoose }: {
  tape: StockTape
  file: Blob
  cursor: ReplayPosition
  onChoose: (index: number) => void
}) {
  const [baseline, setBaseline] = useState<Policy>(baselinePolicy)
  const [variant, setVariant] = useState<Policy>(variantPolicy)
  const [result, setResult] = useState<{ trace: PairedTrace; settings: string } | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const job = useRef<Worker | null>(null)
  const currentSettings = JSON.stringify([baseline, variant])
  const busy = progress !== null

  useEffect(() => () => job.current?.terminate(), [])

  function cancel() {
    job.current?.terminate()
    job.current = null
    setProgress(null)
  }

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (job.current || !validPolicy(baseline) || !validPolicy(variant)) return
    setError('')
    let worker: Worker
    try {
      worker = new Worker(new URL('./backtest.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      setError('The comparison worker could not start in this browser.')
      return
    }
    setProgress(0)
    job.current = worker
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (job.current !== worker) return
      if (data.kind === 'progress') return setProgress(data.value)
      if (data.kind === 'result') setResult({ trace: data.trace, settings: currentSettings })
      else setError(data.message)
      cancel()
    }
    worker.onerror = () => {
      if (job.current !== worker) return
      setError('The comparison could not run. Try a shorter tape.')
      cancel()
    }
    try {
      const buffer = await file.arrayBuffer()
      if (job.current === worker) worker.postMessage({ buffer, baseline, variant }, [buffer])
    } catch (failure) {
      if (job.current !== worker) return
      setError((failure as Error).message)
      cancel()
    }
  }

  return <section className="panel stock-backtest" aria-labelledby="stock-backtest-heading">
    <div className="panel-heading"><h2 id="stock-backtest-heading">Hypothetical fill comparison</h2></div>
    <div className="stock-backtest-content">
      <p className="stock-note">Both quote rules see the same recorded tape. An eligible regular print must pass through a resting quote’s price to create a simulated fill. The tape shows the best prices and reported sizes. Queue position is unobserved. Open orders expire at each close and inventory carries across sessions.</p>
      <form className="stock-backtest-form" onSubmit={event => void run(event)}>
        <div className="stock-policies">
          <PolicyFields run="baseline" policy={baseline} update={setBaseline} disabled={busy} />
          <PolicyFields run="variant" policy={variant} update={setVariant} disabled={busy} />
        </div>
        <div className="stock-inline">
          {busy ? <><button className="secondary" type="button" onClick={cancel}><Square size={14} /> Cancel comparison</button>
            <progress aria-label="Comparison progress" max={1} value={progress} /></> :
            <button type="submit" className="primary" disabled={!validPolicy(baseline) || !validPolicy(variant)}>Run paired comparison</button>}
        </div>
      </form>
      {error && <p className="feedback failure" role="alert">{error}</p>}
      {result && <>
        {result.settings !== currentSettings && <p className="stock-note" role="status">Results show the previous quote settings.</p>}
        <ShowTrace tape={tape} trace={result.trace} cursor={cursor} onChoose={onChoose} />
      </>}
    </div>
  </section>
}

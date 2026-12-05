import { ArrowRight, Focus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { request } from '../api'
import { lessons, time, type Setup } from '../model'
import { eventUrl, triggers, type EventDesign, type EventReport, type Trigger } from './eventModel'
import { EventStudyReport } from './EventStudyReport'

const initial: EventDesign = { count: 20, trigger: 'INFORMED_ORDER', threshold: 8, lookback: 4, horizon: 8, signed: true }
const inputFields = [
  { key: 'count', label: 'Seeds', min: 8, max: 40 },
  { key: 'lookback', label: 'Events before trigger', min: 0, max: 16 },
  { key: 'horizon', label: 'Events after trigger', min: 1, max: 32 },
] as const

export function EventStudyPage({ setup, onReplay, replayBusy }: {
  setup: Setup
  onReplay: (setup: Setup, tick: number) => void
  replayBusy: boolean
}) {
  const [design, setDesign] = useState(initial)
  const [response, setResponse] = useState<{ report: EventReport; url: string; key: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const serial = useRef(0)
  const threshold = design.trigger === 'LARGE_ORDER' || design.trigger === 'REFERENCE_JUMP'
  const signed = design.trigger !== 'BOOK_REFRESH' && design.trigger !== 'PHASE_START'
  const url = eventUrl(setup, { ...design, signed: signed && design.signed })
  const valid = setup.seed + design.count - 1 <= 999_999_999
  const usableTriggers = Object.entries(triggers).filter(([key]) => key !== 'PHASE_START' || setup.scenario === 'REGIME')

  useEffect(() => () => pending.current?.abort(), [])

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || pending.current) return
    const requestController = new AbortController()
    pending.current = requestController
    setBusy(true)
    setError('')
    try {
      const report = await request<EventReport>(url, requestController.signal)
      if (!requestController.signal.aborted) setResponse({ report, url, key: ++serial.current })
    } catch (error) {
      if (!requestController.signal.aborted) setError((error as Error).message)
    } finally {
      if (pending.current === requestController) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  function cancel() {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
  }

  return <div className="research-layout">
    <form className="panel event-design" onSubmit={event => void run(event)} aria-labelledby="event-design-heading">
      <div className="panel-heading"><h2 id="event-design-heading"><Focus size={17} /> Event study design</h2></div>
      <div className="attribution-body">
        <div className="research-source"><strong>{lessons[setup.scenario].title}</strong><p>First seed {setup.seed} · Quote rules from the source experiment</p></div>
        <fieldset className="market-seed-fields event-fields" disabled={busy}>
          <legend className="sr-only">Event sampling inputs</legend>
          <label className="market-control phase-preset"><span>Event trigger</span>
            <select value={design.trigger} onChange={event => setDesign({ ...design, trigger: event.target.value as Trigger })}>
              {usableTriggers.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {threshold && <label className="market-control"><span>{design.trigger === 'LARGE_ORDER' ? 'Minimum incoming units' : 'Minimum jump (ticks)'}</span>
            <input type="number" min={1} max={40} required value={Number.isNaN(design.threshold) ? '' : design.threshold}
              onChange={event => setDesign({ ...design, threshold: event.target.valueAsNumber })} />
          </label>}
          {inputFields.map(field => <label key={field.key} className="market-control">
            <span>{field.label}</span>
            <input type="number" min={field.min} max={field.max} required value={Number.isNaN(design[field.key]) ? '' : design[field.key]}
              onChange={event => setDesign({ ...design, [field.key]: event.target.valueAsNumber })} />
          </label>)}
          {signed && <label className="event-sign"><input type="checkbox" checked={design.signed}
            onChange={event => setDesign({ ...design, signed: event.target.checked })} /> Align reference moves to trigger direction</label>}
        </fieldset>
        {Number.isInteger(design.lookback) && Number.isInteger(design.horizon) &&
          <p className="research-note">Study {time(design.lookback, 250)} before to {time(design.horizon, 250)} after each eligible trigger.</p>}
        {!valid && <p className="research-error" role="status">Use a first seed with room for the entire range.</p>}
        {busy ? <button className="secondary" type="button" onClick={cancel}>Cancel request</button>
          : <button className="primary" type="submit" disabled={!valid}>Run event study <ArrowRight size={16} /></button>}
      </div>
    </form>
    <div className="column">
      {busy && <p className="research-status" role="status">Collecting event-aligned paths…</p>}
      {error && <p className="feedback failure" role="alert">{error}</p>}
      {response ? <>
        {response.url !== url && <p className="research-status" role="status">Settings changed since this study.</p>}
        <EventStudyReport key={response.key} report={response.report} onReplay={onReplay} replayBusy={replayBusy} />
      </> : <section className="panel research-empty"><Focus size={28} /><h2>Look beyond the average fill.</h2>
        <p>Align comparable market events and compare price, P&L and inventory before and after the trigger.</p></section>}
    </div>
  </div>
}

import { ArrowRight, GitBranch } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { request } from '../api'
import { lessons, type Setup } from '../model'
import { RunLabel } from '../RunLabel'
import { AttributionResults } from './AttributionResults'
import { attributionUrl, configValues, type AttributionReport } from './attributionModel'
import { parameters, type Parameter } from './model'

export function AttributionPage({ setup, onReplay, replayBusy, onReset, hasOverride }: {
  setup: Setup
  onReplay: (setup: Setup) => void
  replayBusy: boolean
  onReset: () => void
  hasOverride: boolean
}) {
  const [count, setCount] = useState(12)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [report, setReport] = useState<{ id: number; url: string; report: AttributionReport } | null>(null)
  const serial = useRef(0)
  const pending = useRef<AbortController | null>(null)
  const before = configValues(setup.a)
  const after = configValues(setup.b)
  const changed = (Object.keys(parameters) as Parameter[]).filter(key => before[key] !== after[key])
  const url = attributionUrl(setup, count)
  const validRange = Number.isInteger(count) && count >= 8 && count <= 24 && setup.seed + count - 1 <= 999_999_999

  useEffect(() => () => pending.current?.abort(), [])

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validRange || pending.current) return
    const controller = new AbortController()
    setError('')
    setBusy(true)
    pending.current = controller
    try {
      const next = await request<AttributionReport>(url, controller.signal)
      if (!controller.signal.aborted) setReport({ id: ++serial.current, url, report: next })
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return <div className="research-layout">
    <form className="panel attribution-design" onSubmit={event => void run(event)} aria-labelledby="policy-attribution-heading">
      <div className="panel-heading"><h2 id="policy-attribution-heading"><GitBranch size={17} /> Policy comparison</h2></div>
      <div className="attribution-body">
        <div className="research-source">
          <strong>{lessons[setup.scenario].title}</strong>
          <p>Source experiment · First seed {setup.seed}</p>
        </div>
        <div className="table-scroll attribution-table">
          <table>
            <thead><tr><th scope="col">Changed setting</th><th scope="col"><RunLabel run="baseline" /></th><th scope="col"><RunLabel run="variant" /></th></tr></thead>
            <tbody>{changed.map(key => <tr key={key}><td>{parameters[key].label}</td>
              <td>{before[key]}</td><td>{after[key]}</td></tr>)}</tbody>
          </table>
        </div>
        {!changed.length && <p className="research-note">Both quote rules currently use the same settings.</p>}
        <label className="market-control"><span>Paired seeds</span><input type="number" min={8} max={24} required disabled={busy}
          value={Number.isNaN(count) ? '' : count} onChange={event => setCount(event.target.valueAsNumber)} /></label>
        <p className="research-note">{2 ** changed.length} rule combinations share each seed. The engine averages every setting's marginal effect across all possible change orders.</p>
        {!validRange && <p className="research-error" role="status">Use 8 to 24 seeds within the supported seed range.</p>}
        {busy ? <button className="secondary" type="button" onClick={() => {
          pending.current?.abort()
          pending.current = null
          setBusy(false)
        }}>Cancel request</button> : <button className="primary" type="submit" disabled={!validRange}>Attribute rule changes <ArrowRight size={16} /></button>}
        {hasOverride && <button className="secondary small" type="button" disabled={busy} onClick={onReset}>Use source quote rules</button>}
      </div>
    </form>
    <div className="column">
      {busy && <p className="research-status" role="status">Evaluating rule combinations…</p>}
      {error && <p className="feedback failure" role="alert">{error}</p>}
      {report ? <>
        {report.url !== url && <p className="research-status" role="status">Settings changed since this attribution.</p>}
        <AttributionResults key={report.id} report={report.report} onReplay={onReplay} replayBusy={replayBusy} />
      </> : <section className="panel research-empty"><GitBranch size={28} /><h2>Which settings drove the difference?</h2>
        <p>Compare a setting changed first, changed last, and averaged over all change orders. Inspect a combination to replay the same seed.</p>
      </section>}
    </div>
  </div>
}

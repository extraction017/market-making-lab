import { ArrowDown, FlaskConical, Layers3 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { request } from '../api'
import { lessons, type Setup } from '../model'
import { AttributionPage } from './AttributionPage'
import { EventStudyPage } from './EventStudyPage'
import { ExperimentDesign } from './ExperimentDesign'
import { defaultPlan, researchUrl, type ResearchResult } from './model'
import { ResearchResults } from './ResearchResults'
import './research.css'

export function ResearchPage({ setup, onReplay, onSetup, replayBusy }: {
  setup: Setup
  onReplay: (setup: Setup, anchor?: number) => void
  onSetup: () => void
  replayBusy: boolean
}) {
  const [plan, setPlan] = useState(defaultPlan)
  const [view, setView] = useState<'sweep' | 'attribution' | 'events'>('sweep')
  const [ruleSetup, setRuleSetup] = useState<Setup | null>(null)
  const [completed, setCompleted] = useState<{ url: string; result: ResearchResult; id: number } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const resultId = useRef(0)
  const status = useRef<HTMLDivElement>(null)
  const url = researchUrl(setup, plan)

  useEffect(() => () => pending.current?.abort(), [])

  async function run() {
    if (pending.current) return
    const requestController = new AbortController()
    pending.current = requestController
    setBusy(true)
    setError('')
    try {
      const result = await request<ResearchResult>(url, requestController.signal)
      setCompleted({ result, url, id: ++resultId.current })
      requestAnimationFrame(() => status.current?.focus({ preventScroll: true }))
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

  return <div className="research-page">
    <header className="research-header">
      <div>
        <p className="breadcrumb"><FlaskConical size={14} /> Strategy research</p>
        <h1>Test a parameter range.</h1>
        <p>Find where a quote rule works, then see how the search winner behaves on a fresh set of synthetic tapes.</p>
      </div>
      <div className="research-header-actions">
        {view === 'sweep' && completed && <a className="secondary" href="#research-results" onClick={event => {
          event.preventDefault()
          status.current?.focus()
        }}>View results <ArrowDown size={16} /></a>}
        <div className="segmented" role="group" aria-label="Research view">
          <button type="button" aria-pressed={view === 'sweep'} onClick={() => setView('sweep')}>Parameter sweep</button>
          <button type="button" aria-pressed={view === 'attribution'} onClick={() => {
            setRuleSetup(null)
            setView('attribution')
          }}>Rule attribution</button>
          <button type="button" aria-pressed={view === 'events'} onClick={() => setView('events')}>Event study</button>
        </div>
      </div>
    </header>
    <div hidden={view !== 'attribution'}>
      <AttributionPage setup={ruleSetup ?? setup} onReplay={onReplay} replayBusy={replayBusy}
        hasOverride={ruleSetup !== null} onReset={() => setRuleSetup(null)} />
    </div>
    <div hidden={view !== 'events'}><EventStudyPage key={setup.scenario} setup={setup} onReplay={onReplay} replayBusy={replayBusy} /></div>
    <div hidden={view !== 'sweep'}><div className="research-layout">
      <ExperimentDesign setup={setup} plan={plan} onChange={setPlan} onRun={() => void run()}
        onCancel={cancel} busy={busy} onSetup={onSetup} />
      <div className="column">
        <div id="research-results" className="research-status" ref={status} tabIndex={-1} role="status">
          {busy ? 'Evaluating paired seeds…' : completed ? lessons[completed.result.design.scenario].title + ' sweep'
            + (completed.url !== url ? ' · Design has pending changes' : ' complete') : ''}
        </div>
        {error && <p className="feedback failure" role="alert">{error}</p>}
        {completed ? <ResearchResults key={completed.id} result={completed.result} onReplay={onReplay} replayBusy={replayBusy}
          onExplain={next => { setRuleSetup(next); setView('attribution'); window.scrollTo(0, 0) }} />
          : <section className="panel research-empty">
            <Layers3 size={28} aria-hidden="true" />
            <h2>Search first, then validate.</h2>
            <p>Each cell measures one quote configuration against the same baseline. The holdout result appears after the search identifies a winner.</p>
          </section>}
      </div>
    </div></div>
  </div>
}

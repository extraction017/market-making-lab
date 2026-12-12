import { ArrowDownToLine, ArrowRight, ArrowUpToLine } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { download, request } from '../api'
import { format, type Setup } from '../model'
import { RunLabel } from '../RunLabel'
import { marketUrl, stressUrl, type Preview, type StressResult } from './model'
import { PhaseEditor } from './PhaseEditor'
import { cleanMarket, encodeMarket, isMarket, maxSteps, totalSteps, type MarketProgram } from './program'
import { StressReport } from './StressReport'
import { TapePreview } from './TapePreview'
import './market.css'

type View = 'preview' | 'stress'

export function MarketStudio({ source, onReplay, onSweep, replayBusy }: {
  source: Setup
  onReplay: (setup: Setup, anchor?: number) => void
  onSweep: (setup: Setup) => void
  replayBusy: boolean
}) {
  const [program, setProgram] = useState<MarketProgram | null>(source.market ?? null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [stress, setStress] = useState<StressResult | null>(null)
  const [stressRequest, setStressRequest] = useState('')
  const [seed, setSeed] = useState(source.seed)
  const [count, setCount] = useState(20)
  const [phase, setPhase] = useState(0)
  const [view, setView] = useState<View>('preview')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)
  const upload = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const currentSetup: Setup = { ...source, scenario: 'REGIME', seed, market: program ?? undefined }
  const currentStress = stressUrl(currentSetup, count)
  const valid = isMarket(program) && Number.isInteger(seed) && seed >= 0 && seed <= 999_999_999
  const validStress = valid && Number.isInteger(count) && count >= 8 && count <= 40 && seed + count - 1 <= 999_999_999
  const steps = program ? totalSteps(program) : 0

  useEffect(() => {
    const controller = new AbortController()
    setError('')
    request<Preview>(marketUrl(source.seed, source.market), controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setProgram(current => current ?? result.program)
        setPreview(result)
      }
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message)
    })
    return () => {
      controller.abort()
      pending.current?.abort()
    }
  }, [source, reload])

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || !valid || (view === 'stress' && !validStress)) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (view === 'preview') {
        const result = await request<Preview>(marketUrl(seed, program ?? undefined), controller.signal)
        if (!controller.signal.aborted) setPreview(result)
      } else {
        const result = await request<StressResult>(currentStress, controller.signal)
        if (!controller.signal.aborted) {
          setStress(result)
          setStressRequest(currentStress)
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    } finally {
      if (pending.current === controller) {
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

  async function importProgram(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setNotice('')
    setError('')
    try {
      if (file.size > 64_000) throw new Error('Market program files may be up to 64 KB.')
      const contents: unknown = JSON.parse(await file.text())
      if (!isMarket(contents)) throw new Error('Choose a valid market program JSON file exported from Market Studio.')
      setProgram(cleanMarket(contents))
      setPhase(0)
      setNotice('Market program imported.')
    } catch (error) {
      setError((error as Error).message)
    }
  }

  function replayAt(tick: number) {
    if (preview) onReplay({ ...currentSetup, seed: preview.seed, market: preview.program }, tick)
  }

  return <div className="market-studio">
    <header className="page-head">
      <div>
        <h1>Market Studio</h1>
        <p>Build a synthetic market from regimes with different liquidity and order flow.</p>
      </div>
      <div className="segmented" role="group" aria-label="Market Studio mode">
        <button type="button" disabled={busy} aria-pressed={view === 'preview'} onClick={() => setView('preview')}>Tape preview</button>
        <button type="button" disabled={busy} aria-pressed={view === 'stress'} onClick={() => setView('stress')}>Stress test</button>
      </div>
    </header>
    <div className="market-layout">
      <form className="panel market-editor" onSubmit={event => void generate(event)}>
        <div className="panel-heading">
          <h2>Market program</h2>
          <div className="market-inline">
            <input ref={upload} type="file" accept=".json,application/json" hidden onChange={event => void importProgram(event)} />
            <button type="button" className="icon-btn" disabled={busy} aria-label="Import market program" title="Import market program" onClick={() => upload.current?.click()}><ArrowUpToLine size={15} /></button>
            <button type="button" className="icon-btn" disabled={!valid || busy} aria-label="Export market program" title="Export market program"
              onClick={() => download('market-program.json', JSON.stringify(program, null, 2))}><ArrowDownToLine size={15} /></button>
          </div>
        </div>
        <div className="market-editor-body">
          <fieldset disabled={busy}>
            <legend className="sr-only">Market program inputs</legend>
            <div className="market-seed-fields">
              <label className="market-control"><span>Market seed</span><input type="number" min={0} max={999999999} required
                value={Number.isNaN(seed) ? '' : seed} onChange={event => setSeed(event.target.valueAsNumber)} /></label>
              {view === 'stress' && <label className="market-control"><span>Seeds per case</span><input type="number" min={8} max={40} required
                value={Number.isNaN(count) ? '' : count} onChange={event => setCount(event.target.valueAsNumber)} /></label>}
            </div>
            {program ? <PhaseEditor program={program} selected={phase} onSelect={setPhase} onChange={setProgram} />
              : error ? <button className="secondary" type="button" onClick={() => setReload(value => value + 1)}>Retry default program</button>
                : <p className="market-meta" role="status">Loading the default market program…</p>}
          </fieldset>
          {program && <p className="market-meta" role="status">{format(Number.isNaN(steps) ? null : steps, 0)} events
            {' '}· {Number.isNaN(steps) ? '—' : format(steps / 4, 1) + ' s'} total duration</p>}
          {steps > maxSteps && <p className="research-error" role="alert">Use at most {maxSteps} events across all phases.</p>}
          {view === 'stress' && Number.isInteger(seed) && Number.isInteger(count) && seed + count - 1 > 999_999_999 &&
            <p className="research-error" role="status">Use a first seed with room for the entire range.</p>}
          <section className="studio-strategies">
            <h3>Quote rules for simulation</h3>
            <div><RunLabel run="baseline" /><span>{source.a.halfSpread} ticks · {source.a.latencyMs} ms · {source.a.policy.orderSize} units</span></div>
            <div><RunLabel run="variant" /><span>{source.b.halfSpread} ticks · {source.b.latencyMs} ms · {source.b.policy.orderSize} units</span></div>
          </section>
          <div className="market-action-row">
            {busy ? <button className="secondary" type="button" onClick={cancel}>Cancel request</button>
              : <button className="primary" type="submit" disabled={view === 'preview' ? !valid : !validStress}>
                {view === 'preview' ? 'Generate tape' : 'Run stress cases'} <ArrowRight size={16} />
              </button>}
            <button className="secondary" type="button" disabled={!valid || busy || replayBusy}
              onClick={() => onReplay(currentSetup)}>Run comparison</button>
            <button className="secondary" type="button" disabled={!valid || busy} onClick={() => onSweep(currentSetup)}>Sweep quote rules</button>
          </div>
        </div>
      </form>
      <div className="column">
        {error && <p className="feedback failure" role="alert">{error}</p>}
        {notice && <p className="feedback" role="status">{notice}</p>}
        {busy && <p className="market-meta" role="status">{view === 'preview' ? 'Generating the next tape…' : 'Evaluating paired stress cases…'}</p>}
        {view === 'preview' && preview && <TapePreview
          key={marketUrl(preview.seed, preview.program)} data={preview} replayBusy={replayBusy}
          stale={preview.seed !== seed || (program !== null && encodeMarket(preview.program) !== encodeMarket(program))}
          onReplay={replayAt} />}
        {view === 'stress' && (stress ? <>
          {stressRequest !== currentStress && <p className="market-meta" role="status">Settings changed since this report.</p>}
          <StressReport key={stressRequest} result={stress} onReplay={onReplay} replayBusy={replayBusy} />
        </> : <section className="panel research-empty"><h2>Stress test results</h2>
          <p>Test model changes such as lower depth, heavier orders and a reversed drift. Each case uses the same seed range for both quote rules.</p></section>)}
      </div>
    </div>
  </div>
}

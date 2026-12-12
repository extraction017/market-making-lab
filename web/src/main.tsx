import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUp, ArrowRight, BookOpen, ChartNoAxesCombined, FlaskConical, Layers3, NotebookPen, PanelsTopLeft,
} from 'lucide-react'
import { download, request } from './api'
import { FillComparison } from './FillComparison'
import { maxEntries, newEntry, readNotebook, readShare, recipeFor, writeNotebook, type NotebookEntry, type ReplayRecipe } from './notebook/model'
import { SharePanel } from './notebook/SharePanel'
import { Verification } from './notebook/Verification'
import { Overview, type ReplayExample } from './overview/Overview'
import { Investigation } from './overview/Investigation'
import { QueueExample } from './overview/QueueExample'
import { Controls, Fills, Lesson, RunLabel, type SelectedFill } from './Panels'
import { WorkbenchActions } from './WorkbenchActions'
import { WorkbenchReplay } from './WorkbenchReplay'
import { readTutorialProgress, storeTutorialProgress, tutorialLessons, type TutorialProgress } from './tutorial/model'
import {
  endpoint, format, lessons, preset,
  type Batch, type Comparison, type Mode, type ReplayManifest, type RunKey, type Scenario, type Setup,
} from './model'
import './style.css'
import './diagnostics/diagnostics.css'
import './research/research.css'
import './market/market.css'
import './notebook/notebook.css'
import './workspace.css'

const ResearchPage = lazy(() => import('./research/ResearchPage').then(module => ({ default: module.ResearchPage })))
const MarketStudio = lazy(() => import('./market/MarketStudio').then(module => ({ default: module.MarketStudio })))
const Notebook = lazy(() => import('./notebook/Notebook').then(module => ({ default: module.Notebook })))
const SessionDiagnostics = lazy(() => import('./diagnostics/SessionDiagnostics').then(module => ({ default: module.SessionDiagnostics })))
const StockReplayPage = lazy(() => import('./stockReplay/StockReplayPage').then(module => ({ default: module.StockReplayPage })))
const Tutorial = lazy(() => import('./tutorial/Tutorial').then(module => ({ default: module.Tutorial })))

const pages = ['overview', 'workbench', 'research', 'market', 'stocks', 'library', 'guide', 'tutorial'] as const
type Page = typeof pages[number]

function readPage(hash: string): Page {
  if (hash.startsWith('#replay=')) return 'workbench'
  return pages.find(page => '#' + page === hash) ?? 'overview'
}

function LoadingView() {
  return <section className="panel empty" role="status">Loading the view…</section>
}

function RetainedPage({ active, children }: { active: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active)
  useEffect(() => { if (active) setVisited(true) }, [active])
  return visited || active ? <div hidden={!active}><Suspense fallback={<LoadingView />}>{children}</Suspense></div> : null
}

const destinations = [
  ['workbench', 'Workbench', 'Workbench', PanelsTopLeft],
  ['research', 'Research', 'Research', FlaskConical],
  ['market', 'Market Studio', 'Market', Layers3],
  ['stocks', 'Stock Replay', 'Stock', ChartNoAxesCombined],
  ['library', 'Notebook', 'Notebook', NotebookPen],
] as const
const evidenceViews = ['Executions', 'Diagnostics', 'Investigation', 'Across seeds'] as const

function App() {
  const [setup, setSetup] = useState<Setup>(() => preset('ADVERSE'))
  const [completedSetup, setCompletedSetup] = useState<Setup>(() => preset('ADVERSE'))
  const [data, setData] = useState<Comparison | null>(null)
  const [demo, setDemo] = useState<ReplayExample | null>(null)
  const [demoFailed, setDemoFailed] = useState(false)
  const [tutorial, setTutorial] = useState(readTutorialProgress)
  const [tutorialTask, setTutorialTask] = useState<{ page: 'workbench' | 'research'; text: string } | null>(null)
  const [researchSetup, setResearchSetup] = useState<Setup>(() => preset('ADVERSE'))
  const [marketSource, setMarketSource] = useState<Setup>(() => preset('REGIME'))
  const [batch, setBatch] = useState<Batch | null>(null)
  const [notebook, setNotebook] = useState(readNotebook)
  const [share, setShare] = useState<ReplayRecipe | null>(null)
  const [expected, setExpected] = useState<ReplayManifest | undefined>()
  const [active, setActive] = useState<RunKey>('baseline')
  const [selected, setSelected] = useState<SelectedFill | null>(null)
  const [mode, setMode] = useState<Mode>('pnl')
  const [tick, setTick] = useState(0)
  const [speed, setSpeed] = useState(2)
  const [prediction, setPrediction] = useState<RunKey | null>(null)
  const [reveal, setReveal] = useState(false)
  const [blind, setBlind] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [showSetup, setShowSetup] = useState(false)
  const [evidence, setEvidence] = useState<typeof evidenceViews[number]>('Executions')
  const [busy, setBusy] = useState(false)
  const [batchBusy, setBatchBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [hash, setHash] = useState(() => window.location.hash)
  const page = readPage(hash)
  const tutorialLabel = tutorial.status === 'learning' ? 'Resume tutorial' : 'Tutorial'
  const needsExample = page === 'overview' || (page === 'tutorial' && tutorial.status === 'learning' && tutorial.lesson === 'markout')
  const replay = useRef<HTMLElement>(null)
  const focusFillOnSelect = useRef(false)
  const sessionRequest = useRef<AbortController | null>(null)
  const batchRequest = useRef<AbortController | null>(null)
  const maxTick = data ? data.baseline.points.length - 1 : 0
  const dirty = JSON.stringify(setup) !== JSON.stringify(completedSetup)

  useEffect(() => {
    if (!needsExample || demo || demoFailed) return
    const controller = new AbortController()
    void request<ReplayExample>('/api/replay-example', controller.signal)
      .then(setDemo, () => { if (!controller.signal.aborted) setDemoFailed(true) })
    return () => controller.abort()
  }, [demo, demoFailed, needsExample])

  useEffect(() => {
    if (page === 'tutorial' && (tutorial.status === 'new' || tutorial.status === 'exploring')) {
      updateTutorial({ status: 'learning', lesson: tutorialLessons[0].id })
    }
  }, [page, tutorial.status])

  useEffect(() => {
    if (readPage(hash) !== 'workbench') return
    const recipe = readShare(hash)
    if (recipe) {
      setSetup(recipe.setup)
      setPrediction(null)
      setReveal(false)
      setEvidence('Executions')
      void run(recipe.setup, false, recipe.anchor, false, recipe.manifest, true)
      return
    }
    if (!data && !sessionRequest.current) void run(setup, false)
    if (hash.startsWith('#replay=')) setError('This replay link could not be read.')
  }, [hash])

  useEffect(() => {
    function syncPage() {
      setPlaying(false)
      setShare(null)
      setTutorialTask(null)
      setHash(window.location.hash)
    }
    function pauseWhenHidden() {
      if (document.hidden) setPlaying(false)
    }
    window.addEventListener('popstate', syncPage)
    window.addEventListener('hashchange', syncPage)
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => {
      window.removeEventListener('popstate', syncPage)
      window.removeEventListener('hashchange', syncPage)
      document.removeEventListener('visibilitychange', pauseWhenHidden)
      sessionRequest.current?.abort()
      batchRequest.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!focusFillOnSelect.current) return
    focusFillOnSelect.current = false
    document.getElementById('fill-comparison-heading')?.focus()
  }, [selected])

  useEffect(() => {
    if (!playing || !data) return
    if (tick >= maxTick) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => setTick(tick + 1), data.tickMs / speed)
    return () => window.clearTimeout(timer)
  }, [data, maxTick, playing, speed, tick])

  function seek(next: number) {
    setPlaying(false)
    setTick(Math.max(0, Math.min(maxTick, next)))
  }

  function placeReplay(result: Comparison, anchor?: number) {
    const last = result.baseline.points.length - 1
    const next = Math.min(anchor ?? last, last)
    const fill = anchor === undefined ? undefined : result.baseline.fills.find(fill => fill.tick === next)
    setSelected(fill ? { run: 'baseline', fill } : null)
    setTick(next)
    if (anchor !== undefined) {
      setActive('baseline')
      setMode('reference')
    }
  }

  async function run(next = setup, checkPrediction = true, anchor?: number, fromFill = false, manifest?: ReplayManifest, replace = false) {
    if (!replace && (batchRequest.current || sessionRequest.current)) return
    sessionRequest.current?.abort()
    if (replace && batchRequest.current) {
      batchRequest.current.abort()
      batchRequest.current = null
      setBatchBusy(false)
    }
    const controller = new AbortController()
    sessionRequest.current = controller
    setBusy(true)
    setPlaying(false)
    setError('')
    setNotice('')
    try {
      const result = await request<Comparison>(endpoint('compare', next), controller.signal)
      if (controller.signal.aborted) return
      setData(result)
      setCompletedSetup(next)
      setBatch(null)
      setExpected(manifest)
      placeReplay(result, anchor)
      if (fromFill) {
        setSetup(current => JSON.stringify(current) === JSON.stringify(completedSetup) ? next : current)
      }
      setReveal(checkPrediction && prediction !== null)
      setBlind(false)
      setShowSetup(false)
    } catch (error) {
      if (controller.signal.aborted) return
      if (fromFill) return (error as Error).message
      setError((error as Error).message)
    } finally {
      if (sessionRequest.current === controller) {
        sessionRequest.current = null
        setBusy(false)
      }
    }
  }

  async function runBatch() {
    if (batchRequest.current || sessionRequest.current) return
    const controller = new AbortController()
    batchRequest.current = controller
    setBatchBusy(true)
    setError('')
    try {
      const result = await request<Batch>(endpoint('batch', completedSetup), controller.signal)
      if (!controller.signal.aborted) setBatch(result)
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    } finally {
      if (batchRequest.current === controller) {
        batchRequest.current = null
        setBatchBusy(false)
      }
    }
  }

  function save() {
    if (!data) return
    const recipe = recipeFor(completedSetup, data, tick)
    if (notebook.some(item => item.manifest?.tapeSha256 === recipe.manifest?.tapeSha256
      && item.manifest?.baselineSha256 === recipe.manifest?.baselineSha256
      && item.manifest?.variantSha256 === recipe.manifest?.variantSha256 && item.anchor === recipe.anchor)) {
      setNotice('This replay event is already in the notebook.')
      return
    }
    if (notebook.length >= maxEntries) {
      setNotice('The notebook holds up to ' + maxEntries + ' entries.')
      return
    }
    setNotice(saveNotebook([newEntry(recipe), ...notebook]) ? 'Replay saved to the notebook.' : 'Browser storage is unavailable.')
  }

  function saveNotebook(next: NotebookEntry[]) {
    if (!writeNotebook(next)) return false
    setNotebook(next)
    return true
  }

  function exportRun() {
    if (!data) return
    download('market-making-' + data.scenario.toLowerCase() + '-' + data.seed + '.json', JSON.stringify(data, null, 2))
  }

  function changePage(next: Page) {
    if (next === page) return
    setPlaying(false)
    setTutorialTask(null)
    const nextHash = '#' + next
    window.history.pushState(null, '', nextHash)
    setHash(nextHash)
    window.scrollTo(0, 0)
    requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }))
  }

  function updateTutorial(progress: TutorialProgress) {
    setTutorial(progress)
    storeTutorialProgress(progress)
  }

  function openReplay(next: Setup, anchor?: number, manifest?: ReplayManifest) {
    if (busy || batchBusy) return
    if (page !== 'workbench') setEvidence('Executions')
    changePage('workbench')
    if (page === 'research' && tutorialTask?.page === 'research') {
      setTutorialTask({ page: 'workbench', text: 'Inspect the holdout seed. Compare the fills, then open Diagnostics for the order and quote history.' })
    }
    setSetup(next)
    setPrediction(null)
    setReveal(false)
    setBlind(false)
    if (data && JSON.stringify(next) === JSON.stringify(completedSetup)) {
      setExpected(manifest)
      placeReplay(data, anchor)
    } else {
      void run(next, false, anchor, false, manifest)
    }
  }

  function openResearch() {
    setResearchSetup(completedSetup)
    changePage('research')
  }

  function openMarket() {
    setMarketSource({ ...completedSetup, scenario: 'REGIME', market: data?.market ?? undefined })
    changePage('market')
  }

  function focusReplay() {
    replay.current?.focus({ preventScroll: true })
    replay.current?.scrollIntoView({ block: 'start' })
  }

  function showFill() {
    setEvidence('Executions')
    requestAnimationFrame(() => document.getElementById('fill-comparison-heading')?.focus())
  }

  return <>
    <a className="skip-content" href="#main-content" onClick={event => {
      event.preventDefault()
      document.getElementById('main-content')?.focus()
    }}>Skip to content</a>
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="#overview" onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          changePage('overview')
        }} aria-label="Market Making Lab home" aria-current={page === 'overview' ? 'page' : undefined}>
          <span className="brand-icon" aria-hidden="true" />Market Making Lab
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          {destinations.map(([destination, label, shortLabel, Icon]) => <a key={destination} href={'#' + destination}
            onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              changePage(destination)
            }} aria-label={label} aria-current={page === destination ? 'page' : undefined}>
            <Icon size={16} aria-hidden="true" /><span className="wide-label">{label}</span><span className="compact-label">{shortLabel}</span>
          </a>)}
        </nav>
        <a className="guide-button" href="#guide" onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          changePage('guide')
        }} aria-current={page === 'guide' ? 'page' : undefined}><BookOpen size={16} aria-hidden="true" /><span>Field guide</span></a>
      </div>
    </header>

    <main id="main-content" className={page === 'overview' ? 'main-overview' : page === 'workbench' ? 'main-workbench' : undefined} tabIndex={-1}>
      {tutorial.status === 'new' && page !== 'overview' && page !== 'tutorial' && !hash.startsWith('#replay=') &&
        <aside className="tutorial-task" aria-label="First visit">
          <p><strong>First time in the lab?</strong> Learn the basics in four short lessons.</p>
          <div className="tutorial-task-actions">
            <button type="button" className="secondary" onClick={() => changePage('tutorial')}>Continue tutorial</button>
            <button type="button" className="secondary" onClick={() => updateTutorial({ status: 'exploring' })}>Explore on my own</button>
          </div>
        </aside>}
      {tutorialTask?.page === page && <aside className="tutorial-task" aria-label="Tutorial task">
        <p><strong>Try it in the lab</strong> {tutorialTask.text}</p>
        <button className="secondary" type="button" onClick={() => changePage('tutorial')}>Back to tutorial</button>
      </aside>}
      {page === 'overview' && <Overview demo={demo} demoFailed={demoFailed} onRetry={() => setDemoFailed(false)} replayBusy={busy || batchBusy}
        onOpen={(scenario: Scenario, anchor) => openReplay(preset(scenario), anchor)}
        onResearch={() => changePage('research')} onMarket={() => changePage('market')}
        welcome={tutorial.status === 'new'} tutorialLabel={tutorialLabel} onTutorial={() => changePage('tutorial')}
        onExplore={() => updateTutorial({ status: 'exploring' })} />}
      {page === 'tutorial' && <Suspense fallback={<LoadingView />}>
        <Tutorial progress={tutorial} example={demo} replayBusy={busy || batchBusy}
          onLesson={lesson => updateTutorial({ status: 'learning', lesson })}
          onFinish={() => updateTutorial({ status: 'finished' })}
          onExplore={() => changePage('workbench')}
          onLab={(action, text) => {
            if (action.type === 'replay') {
              openReplay(action.setup, action.tick)
              setTutorialTask({ page: 'workbench', text })
            } else {
              changePage('research')
              setTutorialTask({ page: 'research', text })
            }
          }} />
      </Suspense>}
      <RetainedPage active={page === 'research'}><ResearchPage setup={researchSetup} onReplay={openReplay}
        onSetup={() => { setShowSetup(true); changePage('workbench') }} replayBusy={busy || batchBusy} /></RetainedPage>
      <RetainedPage active={page === 'market'}><MarketStudio key={JSON.stringify(marketSource)}
        source={marketSource} onReplay={openReplay} replayBusy={busy || batchBusy}
        onSweep={market => { setResearchSetup(market); changePage('research') }} /></RetainedPage>
      <RetainedPage active={page === 'stocks'}><StockReplayPage active={page === 'stocks'} /></RetainedPage>
      {page === 'workbench' && <>
        <header className="page-head workbench-head">
          <div>
            <p className="workbench-context">Synthetic market simulator</p>
            <h1>Workbench</h1>
          </div>
          <WorkbenchActions available={Boolean(data && !blind && !busy && !batchBusy)} canPractice={Boolean(data && !busy)}
            blind={blind} showSetup={showSetup} onSetup={() => setShowSetup(!showSetup)}
            onPractice={() => {
              setBlind(!blind)
              setShowSetup(!blind)
              setPlaying(false)
              setReveal(false)
              setNotice('')
            }}
            onSweep={openResearch} onStress={openMarket} onSave={save} onExport={exportRun}
            onShare={() => { if (data) setShare(recipeFor(completedSetup, data, tick)) }} />
        </header>
        {notice && <p className="feedback" role="status">{notice}</p>}
        {error && <p className="feedback failure" role="alert">{error}</p>}
        <div className="workbench-grid">
          <aside id="workbench-setup" className="column workbench-setup" data-open={showSetup || blind || !data}>
            <Controls setup={setup} onScenario={scenario => {
              setSetup(preset(scenario, Number.isNaN(setup.seed) ? 42 : setup.seed))
              setPrediction(null)
              setReveal(false)
            }} onChange={next => { setSetup(next); setReveal(false) }} onRun={() => void run()}
              onReset={() => { setSetup(preset(setup.scenario)); setPrediction(null); setReveal(false) }}
              busy={busy || batchBusy} dirty={dirty} />
            <details className="scenario-notes" open={blind || reveal || undefined}>
              <summary>Scenario notes</summary>
              <Lesson scenario={setup.scenario} data={data} prediction={prediction}
                onPredict={next => { setPrediction(next); setReveal(false) }} reveal={reveal} />
            </details>
          </aside>

          <div className="column results" aria-busy={busy}>
            {data && !blind ? <>
              <WorkbenchReplay data={data} tick={tick} mode={mode} onMode={setMode} selected={selected}
                playing={playing} speed={speed} active={active} onActive={setActive} onSpeed={setSpeed} onSeek={seek}
                onToggle={() => {
                  if (!playing && tick === maxTick) setTick(0)
                  setPlaying(!playing)
                }}
                onCompareFill={data.scenario === 'ADVERSE' && selected?.run === 'baseline' ? showFill : undefined}
                panelRef={replay} />
              {expected && <Verification key={data.manifest.tapeSha256 + data.manifest.variantSha256} actual={data.manifest} expected={expected} />}
              <div className="evidence-workspace">
                <div className="section-switch" role="group" aria-label="Replay evidence">
                  {evidenceViews.map(view => <button type="button" key={view} aria-pressed={evidence === view}
                    onClick={() => setEvidence(view)}>{view}</button>)}
                  <button className="back-to-replay" type="button" onClick={focusReplay}>Replay <ArrowUp size={14} /></button>
                </div>
                <RetainedPage active={evidence === 'Executions'}>
                  <div className="column evidence-body-stack">
                    {data.scenario === 'ADVERSE' && selected?.run === 'baseline' && <FillComparison
                      data={data} fill={selected.fill} tick={tick} busy={busy || batchBusy} onSeek={seek}
                      onRerun={halfSpread => run({
                        ...completedSetup, b: { ...completedSetup.b, halfSpread },
                      }, false, selected.fill.tick, true)} />}
                    <Fills data={data} active={active} onActive={setActive} selected={selected}
                      onSelect={selection => {
                        focusFillOnSelect.current = data.scenario === 'ADVERSE' && selection.run === 'baseline'
                        setSelected(selection)
                        seek(selection.fill.tick)
                        if (focusFillOnSelect.current) setMode('reference')
                      }} onSeek={seek} />
                  </div>
                </RetainedPage>

                <RetainedPage active={evidence === 'Diagnostics'}>
                  <div className="column evidence-body-stack">
                    <SessionDiagnostics key={JSON.stringify(completedSetup)} data={data} tick={tick} onSeek={seek} />
                    <details className="panel accounting">
                      <summary>P&L attribution</summary>
                      <div className="table-scroll">
                        <table>
                          <thead><tr><th>Component</th><th><RunLabel run="baseline" /></th><th><RunLabel run="variant" /></th></tr></thead>
                          <tbody>
                            {([
                              ['Execution edge', 'executionEdge'],
                              ['Inventory revaluation', 'inventoryRevaluation'],
                              ['Maker fees', 'fees'],
                            ] as const).map(([label, key]) => <tr key={key}><td>{label}</td>
                              <td>{format(data.baseline.metrics[key] * (key === 'fees' ? -1 : 1), 2, true)}</td>
                              <td>{format(data.variant.metrics[key] * (key === 'fees' ? -1 : 1), 2, true)}</td>
                            </tr>)}
                          </tbody>
                        </table>
                      </div>
                    </details>
                    {!expected && <Verification actual={data.manifest} />}
                  </div>
                </RetainedPage>

                <RetainedPage active={evidence === 'Investigation'}>
                  <Investigation key={data.scenario + '-' + data.seed} data={data} busy={busy || batchBusy}
                    onInspect={anchor => {
                      setPlaying(false)
                      placeReplay(data, anchor)
                      focusReplay()
                    }} onTry={openReplay} />
                </RetainedPage>

                <RetainedPage active={evidence === 'Across seeds'}>
                  <section className="panel robustness">
                    <div className="panel-heading"><h2>Across seeds</h2>
                      <button className="secondary small" onClick={() => void runBatch()} disabled={batchBusy || busy}>
                        {batchBusy ? 'Running?' : 'Compare 20 seeds'}
                      </button>
                    </div>
                    <p className="robustness-copy">Run the same two quote rules on 20 consecutive seeds, starting at {data.seed}.</p>
                    {batch && <>
                      <div className="batch-metrics">
                        <div><span>Mean P&L difference</span><strong>{format(batch.meanDelta, 1, true)}</strong></div>
                        <div><span>Median P&L difference</span><strong>{format(batch.medianDelta, 1, true)}</strong></div>
                        <div><span>Variant wins</span><strong>{batch.variantWins} / {batch.seeds.length}</strong></div>
                      </div>
                      <details><summary>Inspect paired seed results</summary>
                        <div className="table-scroll">
                          <table><thead><tr><th>Seed</th><th>Baseline P&L</th><th>Variant P&L</th><th>Difference</th></tr></thead>
                            <tbody>{batch.seeds.map(item => <tr key={item.seed}><td>{item.seed}</td><td>{format(item.baselinePnl, 1)}</td><td>{format(item.variantPnl, 1)}</td><td>{format(item.delta, 1, true)}</td></tr>)}</tbody>
                          </table>
                        </div>
                      </details>
                    </>}
                  </section>
                </RetainedPage>
              </div>
            </> : <section className="panel empty"><h2>{busy ? 'Loading the session' : blind ? 'Make a prediction, then run the comparison' : 'Run a comparison to open the replay'}</h2></section>}
          </div>
        </div>
      </>}
      {page === 'library' && <Suspense fallback={<LoadingView />}>
        <Notebook entries={notebook} onUpdate={saveNotebook} replayBusy={busy || batchBusy}
          onReplay={recipe => openReplay(recipe.setup, recipe.anchor, recipe.manifest)} />
      </Suspense>}
      {page === 'guide' && <section className="panel standalone guide">
        <h1>Field guide</h1><p>Definitions for reading the replay and running paired comparisons.</p>
        <button type="button" className="secondary guide-tutorial" onClick={() => changePage('tutorial')}><BookOpen size={16} /> {tutorialLabel}</button>
        <dl>
          <div><dt>Reference and half-spread</dt><dd>The reference price comes from the shared synthetic tape. The half-spread is the target distance from that reference on each side before inventory skew.</dd></div>
          <div><dt>Execution priority</dt><dd>The highest bid or lowest ask trades first. Orders with the same price are matched in arrival order. A quote that changes price goes to the back of its new level.
            <QueueExample /></dd></div>
          <div><dt>Markout</dt><dd>For a maker buy, subtract the execution price from the reference two seconds later. For a sell, reverse the subtraction. The session average weights fills by executed quantity and omits fills whose horizon falls after the tape ends.</dd></div>
          <div><dt>Session P&L</dt><dd>Cash plus net inventory marked at the synthetic reference, in tick × unit. Cash includes any configured maker fees. The simulator carries terminal inventory at that reference.</dd></div>
          <div><dt>Comparing seeds</dt><dd>Each seed generates the same incoming flow for both runs. The batch summarizes how often the variant leads in session P&L within this synthetic market model.</dd></div>
          <div><dt>Parameter search and holdout</dt><dd>The Research Lab ranks quote rules on one seed range and evaluates the search winner on a disjoint range. Its paired interval summarizes uncertainty over simulated seeds.</dd></div>
          <div><dt>Stress cases</dt><dd>Market Studio varies inputs such as depth, order size and price noise. Within each case, both strategies face the same transformed tape and seed range.</dd></div>
        </dl>
      </section>}
    </main>
    {share && <SharePanel recipe={share} onClose={() => setShare(null)} />}
    <footer><span>Market Making Lab</span>{page !== 'tutorial' && <a className="footer-tutorial" href="#tutorial" onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      changePage('tutorial')
    }}>{tutorialLabel}</a>}<span>{page === 'stocks' ? 'Stock Replay · US regular sessions' : 'Single instrument · Synthetic data · Prices in 0.01 increments'}</span></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)

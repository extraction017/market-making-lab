import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, Bookmark, Compass, Grid2X2, Link2, Pause, Play, RotateCcw, Target as TargetIcon,
} from 'lucide-react'
import { download, request } from './api'
import { Chart } from './Chart'
import { FillComparison } from './FillComparison'
import { RegimeReplay } from './market/RegimeReplay'
import { maxEntries, newEntry, readNotebook, readShare, recipeFor, writeNotebook, type NotebookEntry, type ReplayRecipe } from './notebook/model'
import { SharePanel } from './notebook/SharePanel'
import { Verification } from './notebook/Verification'
import { Overview } from './overview/Overview'
import { Investigation } from './overview/Investigation'
import { QueueExample } from './overview/QueueExample'
import { Controls, Depth, Fills, Lesson, MetricsStrip, RunLabel, type SelectedFill } from './Panels'
import {
  endpoint, format, lessons, preset, price, time,
  type Batch, type Comparison, type Mode, type ReplayManifest, type RunKey, type Scenario, type Setup,
} from './model'
import './style.css'
import './diagnostics/diagnostics.css'
import './research/research.css'
import './market/market.css'
import './notebook/notebook.css'

const ResearchPage = lazy(() => import('./research/ResearchPage').then(module => ({ default: module.ResearchPage })))
const MarketStudio = lazy(() => import('./market/MarketStudio').then(module => ({ default: module.MarketStudio })))
const Notebook = lazy(() => import('./notebook/Notebook').then(module => ({ default: module.Notebook })))
const SessionDiagnostics = lazy(() => import('./diagnostics/SessionDiagnostics').then(module => ({ default: module.SessionDiagnostics })))
const StockReplayPage = lazy(() => import('./stockReplay/StockReplayPage').then(module => ({ default: module.StockReplayPage })))

const pages = ['overview', 'workbench', 'research', 'market', 'stocks', 'library', 'guide'] as const
type Page = typeof pages[number]

function readPage(): Page {
  if (window.location.hash.startsWith('#replay=')) return 'workbench'
  return pages.find(page => '#' + page === window.location.hash) ?? 'overview'
}

function LoadingView() {
  return <section className="panel empty" role="status">Loading the view…</section>
}

function RetainedPage({ active, children }: { active: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active)
  useEffect(() => { if (active) setVisited(true) }, [active])
  return visited || active ? <div hidden={!active}><Suspense fallback={<LoadingView />}>{children}</Suspense></div> : null
}

const modes: { key: Mode; label: string }[] = [
  { key: 'pnl', label: 'P&L' }, { key: 'reference', label: 'Reference' }, { key: 'inventory', label: 'Inventory' },
]

function App() {
  const [setup, setSetup] = useState<Setup>(() => preset('ADVERSE'))
  const [completedSetup, setCompletedSetup] = useState<Setup>(() => preset('ADVERSE'))
  const [data, setData] = useState<Comparison | null>(null)
  const [demo, setDemo] = useState<Comparison | null>(null)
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
  const [busy, setBusy] = useState(true)
  const [batchBusy, setBatchBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(readPage)
  const [introMotion, setIntroMotion] = useState(() => readPage() === 'overview')
  const replay = useRef<HTMLElement>(null)
  const focusFillOnSelect = useRef(false)
  const maxTick = data ? data.baseline.points.length - 1 : 0
  const dirty = JSON.stringify(setup) !== JSON.stringify(completedSetup)

  useEffect(() => {
    const controller = new AbortController()
    const fragment = window.location.hash
    const recipe = readShare(fragment)
    if (fragment.startsWith('#replay=') && !recipe) setError('This replay link could not be read.')
    const start = recipe?.setup ?? preset('ADVERSE')
    const demoRequest = request<Comparison>(endpoint('compare', preset('ADVERSE')), controller.signal)
    void demoRequest.then(setDemo, () => undefined)
    const session = recipe ? request<Comparison>(endpoint('compare', start), controller.signal) : demoRequest
    session
      .then(result => {
        setData(result)
        setSetup(start)
        setCompletedSetup(start)
        setExpected(recipe?.manifest)
        placeReplay(result, recipe?.anchor)
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    function syncPage() {
      setPlaying(false)
      setIntroMotion(false)
      setPage(readPage())
    }
    window.addEventListener('popstate', syncPage)
    window.addEventListener('hashchange', syncPage)
    return () => {
      window.removeEventListener('popstate', syncPage)
      window.removeEventListener('hashchange', syncPage)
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

  async function run(next = setup, checkPrediction = true, anchor?: number, fromFill = false, manifest?: ReplayManifest) {
    if (busy || batchBusy) return
    setBusy(true)
    setPlaying(false)
    setError('')
    setNotice('')
    try {
      const result = await request<Comparison>(endpoint('compare', next))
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
    } catch (error) {
      if (fromFill) return (error as Error).message
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function runBatch() {
    setBatchBusy(true)
    setError('')
    try {
      setBatch(await request<Batch>(endpoint('batch', completedSetup)))
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBatchBusy(false)
    }
  }

  function save() {
    if (!data) return
    const recipe = recipeFor(completedSetup, data, selected?.fill.tick ?? tick)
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
    setIntroMotion(false)
    window.history.pushState(null, '', '#' + next)
    setPage(next)
    window.scrollTo(0, 0)
  }

  function openReplay(next: Setup, anchor?: number, manifest?: ReplayManifest) {
    if (busy || batchBusy) return
    changePage('workbench')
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

  return <>
    <a className="skip-content" href="#main-content" onClick={event => {
      event.preventDefault()
      document.getElementById('main-content')?.focus()
    }}>Skip to content</a>
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={() => changePage('overview')} aria-label="Market Making Lab home" aria-current={page === 'overview' ? 'page' : undefined}><span className="brand-icon" aria-hidden="true" />Market Making Lab</button>
        <nav className="main-nav" aria-label="Main navigation">
          <button onClick={() => changePage('workbench')} aria-current={page === 'workbench' ? 'page' : undefined}>Workbench</button>
          <button onClick={() => changePage('research')} aria-current={page === 'research' ? 'page' : undefined}>Research</button>
          <button onClick={() => changePage('market')} aria-current={page === 'market' ? 'page' : undefined}>Market</button>
          <button onClick={() => changePage('stocks')} aria-current={page === 'stocks' ? 'page' : undefined}>Stock Replay</button>
          <button onClick={() => changePage('library')} aria-current={page === 'library' ? 'page' : undefined}>Notebook</button>
        </nav>
        <button className="guide-button" onClick={() => changePage('guide')} aria-current={page === 'guide' ? 'page' : undefined}>Field guide</button>
      </div>
    </header>

    <main id="main-content" className={page === 'overview' ? 'main-overview' : page === 'workbench' ? 'main-workbench' : undefined} tabIndex={-1}>
      {page === 'overview' && <Overview demo={demo} animate={introMotion} replayBusy={busy || batchBusy}
        onOpen={(scenario: Scenario, anchor) => openReplay(preset(scenario), anchor)}
        onResearch={() => changePage('research')} onMarket={() => changePage('market')} />}
      <RetainedPage active={page === 'research'}><ResearchPage setup={researchSetup} onReplay={openReplay}
        onSetup={() => changePage('workbench')} replayBusy={busy || batchBusy} /></RetainedPage>
      <RetainedPage active={page === 'market'}><MarketStudio key={JSON.stringify(marketSource)}
        source={marketSource} onReplay={openReplay} replayBusy={busy || batchBusy}
        onSweep={market => { setResearchSetup(market); changePage('research') }} /></RetainedPage>
      <RetainedPage active={page === 'stocks'}><StockReplayPage active={page === 'stocks'} /></RetainedPage>
      {page === 'workbench' && <>
        <header className="page-head workbench-head">
          <div>
            <h1>Workbench</h1>
            <p>{lessons[data?.scenario ?? setup.scenario].title}</p>
          </div>
          <div className="page-actions">
            <div className="action-group" role="group" aria-label="Experiment actions">
              <button className="secondary" disabled={!data || busy} aria-pressed={blind} onClick={() => {
                setBlind(!blind)
                setPlaying(false)
                setReveal(false)
                setNotice('')
              }}><TargetIcon size={15} /> {blind ? 'Show results' : 'Practice blind'}</button>
              <button className="secondary" disabled={!data || blind || busy} onClick={openResearch}><Grid2X2 size={15} /> Sweep this setup</button>
              <button className="secondary" disabled={!data || blind || busy} onClick={openMarket}><Compass size={15} /> Stress this setup</button>
            </div>
            <div className="action-group" role="group" aria-label="Replay actions">
              <button className="secondary" disabled={!data || blind} onClick={save}><Bookmark size={15} /> Save replay</button>
              <button className="secondary" disabled={!data || blind} onClick={() => {
                if (data) setShare(recipeFor(completedSetup, data, selected?.fill.tick ?? tick))
              }}><Link2 size={15} /> Share replay</button>
              <button className="secondary" disabled={!data || blind} onClick={exportRun}><ArrowDownToLine size={15} /> Export JSON</button>
            </div>
            {data && !blind && <button className="secondary jump-to-replay" onClick={focusReplay}>Jump to replay <ArrowDown size={15} /></button>}
          </div>
        </header>
        {notice && <p className="feedback" role="status">{notice}</p>}
        {error && <p className="feedback failure" role="alert">{error}</p>}
        <div className="workbench-grid">
          <aside className="column workbench-setup">
            <Controls setup={setup} onScenario={scenario => {
              setSetup(preset(scenario, Number.isNaN(setup.seed) ? 42 : setup.seed))
              setPrediction(null)
              setReveal(false)
            }} onChange={next => { setSetup(next); setReveal(false) }} onRun={() => void run()}
              onReset={() => { setSetup(preset(setup.scenario)); setPrediction(null); setReveal(false) }}
              busy={busy || batchBusy} dirty={dirty} />
            <Lesson scenario={setup.scenario} data={data} prediction={prediction}
              onPredict={next => { setPrediction(next); setReveal(false) }} reveal={reveal} />
          </aside>

          <div className="column results">
            {data && !blind ? <>
              <section className="panel featured-panel replay" ref={replay} tabIndex={-1} aria-labelledby="session-heading">
                <div className="panel-heading replay-heading">
                  <div>
                    <h2 id="session-heading">Session replay</h2>
                    <p className="chart-meta">Seed {data.seed} / {time(maxTick, data.tickMs)}</p>
                  </div>
                  <div className="replay-heading-actions">
                    {data.scenario === 'ADVERSE' && selected?.run === 'baseline' && <button className="secondary small"
                      onClick={() => document.getElementById('fill-comparison-heading')?.focus()}>Compare selected fill <ArrowDown size={14} /></button>}
                    <div className="segmented" role="group" aria-label="Chart metric">
                      {modes.map(option => <button key={option.key} aria-pressed={option.key === mode} onClick={() => setMode(option.key)}>{option.label}</button>)}
                    </div>
                  </div>
                </div>
                <div className="replay-screen">
                  <div className="chart-bar">
                    <div className="legend">
                      {mode === 'reference' ? <span className="baseline"><i /> Shared reference</span>
                        : <><RunLabel run="baseline" /><RunLabel run="variant" /></>}
                      {selected && <span className="chart-fill"><i /> Fill at {time(selected.fill.tick, data.tickMs)}</span>}
                    </div>
                    <span className="chart-reading" role="group" aria-label="Value at the replay cursor">
                      {mode === 'reference' ? price(data.baseline.points[tick].reference)
                        : <><span className="baseline"><span className="sr-only">Baseline </span>{format(data.baseline.points[tick][mode], mode === 'pnl' ? 1 : 0)}</span>
                          <span className="variant"><span className="sr-only">Variant </span>{format(data.variant.points[tick][mode], mode === 'pnl' ? 1 : 0)}</span></>}
                      {mode !== 'reference' && <span className="chart-unit">{mode === 'pnl' ? 'tick × unit' : 'units'}</span>}
                    </span>
                  </div>
                  <Chart data={data} mode={mode} tick={tick} fill={selected?.fill} onSeek={seek} />
                  <div className="player">
                    <button className="play-btn" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={() => {
                      if (playing) setPlaying(false)
                      else { if (tick === maxTick) setTick(0); setPlaying(true) }
                    }}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
                    <button className="icon-btn step" title="Previous event" aria-label="Previous event" onClick={() => seek(tick - 1)} disabled={tick === 0}><ArrowLeft size={15} /></button>
                    <button className="icon-btn step" title="Next event" aria-label="Next event" onClick={() => seek(tick + 1)} disabled={tick === maxTick}><ArrowRight size={15} /></button>
                    <input aria-label="Replay timeline" aria-valuetext={time(tick, data.tickMs)} type="range" min={0} max={maxTick}
                      value={tick} onChange={event => seek(Number(event.target.value))} />
                    <output>{time(tick, data.tickMs)}</output>
                    <label className="speed">
                      <span className="sr-only">Replay speed</span>
                      <select value={speed} onChange={event => setSpeed(Number(event.target.value))}>
                        {[1, 2, 4, 8].map(option => <option key={option} value={option}>{option}×</option>)}
                      </select>
                    </label>
                    <button className="icon-btn" title="Go to start" aria-label="Go to start" onClick={() => seek(0)}><RotateCcw size={15} /></button>
                  </div>
                </div>
                <RegimeReplay data={data} tick={tick} onSeek={seek} />
                <MetricsStrip data={data} />
                <details>
                  <summary>P&L attribution</summary>
                  <div className="table-scroll attribution">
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
              </section>

              <Investigation key={data.scenario + '-' + data.seed} data={data} busy={busy || batchBusy}
                onInspect={anchor => {
                  setPlaying(false)
                  placeReplay(data, anchor)
                  focusReplay()
                }} onTry={openReplay} />

              <div className="inspect-grid">
                <Depth data={data} tick={tick} active={active} onActive={setActive} />
                <Fills data={data} active={active} onActive={setActive} selected={selected}
                  onSelect={selection => {
                    focusFillOnSelect.current = data.scenario === 'ADVERSE' && selection.run === 'baseline'
                    setSelected(selection)
                    seek(selection.fill.tick)
                    if (data.scenario === 'ADVERSE' && selection.run === 'baseline') setMode('reference')
                  }} onSeek={seek} />
              </div>

              {data.scenario === 'ADVERSE' && selected?.run === 'baseline' && <FillComparison
                data={data} fill={selected.fill} tick={tick} busy={busy || batchBusy} onSeek={seek}
                onRerun={halfSpread => run({
                  ...completedSetup, b: { ...completedSetup.b, halfSpread },
                }, false, selected.fill.tick, true)} />}

              <Suspense fallback={<LoadingView />}>
                <SessionDiagnostics key={JSON.stringify(completedSetup)} data={data} tick={tick} onSeek={seek} />
              </Suspense>
              <Verification key={data.manifest.tapeSha256 + data.manifest.variantSha256} actual={data.manifest} expected={expected} />

              <section className="panel robustness">
                <div className="panel-heading"><h2>Across seeds</h2>
                  <button className="secondary small" onClick={() => void runBatch()} disabled={batchBusy || busy}>
                    {batchBusy ? 'Running…' : 'Compare 20 seeds'}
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
    <footer><span>Market Making Lab</span><span>{page === 'stocks' ? 'Stock Replay · US regular sessions' : 'Single instrument · Synthetic data · Prices in 0.01 increments'}</span></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)

import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BarChart3, Bookmark, ChevronRight,
  CircleHelp, FlaskConical, Gauge, Pause, Play, RotateCcw, ScanLine, Target as TargetIcon, Trash2,
} from 'lucide-react'
import { Chart } from './Chart'
import { Controls, Depth, Fills, Lesson, MetricsStrip, RunLabel, type SelectedFill } from './Panels'
import {
  endpoint, format, lessons, preset, readLibrary, storeLibrary, time,
  type Batch, type Comparison, type Mode, type RunKey, type SavedRun, type Setup,
} from './model'
import './style.css'

async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error('The simulation request failed. Check your settings and try again.')
  return response.json() as Promise<T>
}

const modes: { key: Mode; label: string }[] = [
  { key: 'pnl', label: 'P&L' }, { key: 'reference', label: 'Reference' }, { key: 'inventory', label: 'Inventory' },
]

function App() {
  const [setup, setSetup] = useState<Setup>(() => preset('ADVERSE'))
  const [completedSetup, setCompletedSetup] = useState<Setup>(() => preset('ADVERSE'))
  const [data, setData] = useState<Comparison | null>(null)
  const [batch, setBatch] = useState<Batch | null>(null)
  const [library, setLibrary] = useState(readLibrary)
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
  const [page, setPage] = useState<'workbench' | 'library' | 'guide'>('workbench')
  const maxTick = data ? data.baseline.points.length - 1 : 0
  const dirty = JSON.stringify(setup) !== JSON.stringify(completedSetup)

  useEffect(() => {
    const controller = new AbortController()
    request<Comparison>(endpoint('compare', preset('ADVERSE')), controller.signal)
      .then(result => { setData(result); setTick(result.baseline.points.length - 1) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [])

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

  async function run(next = setup, checkPrediction = true) {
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
      setSelected(null)
      setTick(result.baseline.points.length - 1)
      setReveal(checkPrediction && prediction !== null)
      setBlind(false)
    } catch (error) {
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
    if (library.some(item => JSON.stringify(item.setup) === JSON.stringify(completedSetup))) {
      setNotice('This setup is already in your library.')
      return
    }
    const next = [{ id: crypto.randomUUID(), savedAt: new Date().toISOString(), setup: completedSetup }, ...library].slice(0, 12)
    if (storeLibrary(next)) {
      setLibrary(next)
      setNotice('Setup saved to your library.')
    } else {
      setNotice('Browser storage is unavailable.')
    }
  }

  function remove(id: string) {
    const next = library.filter(item => item.id !== id)
    if (storeLibrary(next)) setLibrary(next)
  }

  function load(item: SavedRun) {
    setSetup(item.setup)
    setPrediction(null)
    setPage('workbench')
    void run(item.setup, false)
  }

  function exportRun() {
    if (!data) return
    const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = href
    link.download = 'market-making-' + data.scenario.toLowerCase() + '-' + data.seed + '.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(href), 1000)
  }

  function changePage(next: typeof page) {
    setPlaying(false)
    setPage(next)
  }

  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={() => changePage('workbench')}><span className="brand-icon"><Activity size={21} /></span> Market Making Lab</button>
        <nav aria-label="Main navigation">
          <button onClick={() => changePage('workbench')} aria-current={page === 'workbench' ? 'page' : undefined}><FlaskConical size={16} /> Workbench</button>
          <button onClick={() => changePage('library')} aria-current={page === 'library' ? 'page' : undefined}><Bookmark size={16} /> Library</button>
        </nav>
        <button className="guide-button" onClick={() => changePage('guide')} aria-current={page === 'guide' ? 'page' : undefined}><CircleHelp size={17} /> <span>Field guide</span></button>
      </div>
    </header>

    <main>
      {page === 'workbench' && <>
        <div className="page-head">
          <div>
            <div className="breadcrumb">Workbench <ChevronRight size={13} /> {lessons[data?.scenario ?? setup.scenario].title}</div>
            <h1>Market microstructure</h1>
            <p>Run a controlled experiment, then replay the fills that explain it.</p>
          </div>
          <div className="page-actions">
            <button className="secondary" disabled={!data || busy} aria-pressed={blind} onClick={() => {
              setBlind(!blind)
              setPlaying(false)
              setReveal(false)
              setNotice('')
            }}><TargetIcon size={16} /> {blind ? 'Show results' : 'Practice blind'}</button>
            <button className="secondary" disabled={!data || blind} onClick={exportRun}><ArrowDownToLine size={16} /> Export JSON</button>
            <button className="secondary" disabled={!data || blind} onClick={save}><Bookmark size={16} /> Save setup</button>
          </div>
        </div>
        {notice && <p className="feedback" role="status">{notice}</p>}
        {error && <p className="feedback failure" role="alert">{error}</p>}
        <div className="workbench-grid">
          <aside className="column">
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
              <section className="panel replay">
                <div className="panel-heading replay-heading">
                  <div>
                    <h2><BarChart3 size={18} /> Session replay</h2>
                    <p className="chart-meta"><span className="status-dot" /> Synthetic tape <span>·</span> Seed {data.seed} <span>·</span> {time(maxTick, data.tickMs)}</p>
                  </div>
                  <div className="segmented" aria-label="Chart metric">
                    {modes.map(option => <button key={option.key} aria-pressed={option.key === mode} onClick={() => setMode(option.key)}>{option.label}</button>)}
                  </div>
                </div>
                <MetricsStrip data={data} />
                <div className="chart-bar">
                  <div className="legend">
                    {mode === 'reference' ? <span className="baseline"><i /> Shared reference</span>
                      : <><RunLabel run="baseline" /><RunLabel run="variant" /></>}
                  </div>
                  <span>{mode === 'pnl' ? 'P&L · tick × unit' : mode === 'reference' ? 'Reference price' : 'Inventory · units'}</span>
                </div>
                <Chart data={data} mode={mode} tick={tick} onSeek={seek} />
                <div className="player">
                  <button className="play-btn" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={() => {
                    if (playing) setPlaying(false)
                    else { if (tick === maxTick) setTick(0); setPlaying(true) }
                  }}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
                  <button className="icon-btn step" title="Previous event" aria-label="Previous event" onClick={() => seek(tick - 1)} disabled={tick === 0}><ArrowLeft size={15} /></button>
                  <button className="icon-btn step" title="Next event" aria-label="Next event" onClick={() => seek(tick + 1)} disabled={tick === maxTick}><ArrowRight size={15} /></button>
                  <input aria-label="Replay timeline" type="range" min={0} max={maxTick} value={tick} onChange={event => seek(Number(event.target.value))} />
                  <output>{time(tick, data.tickMs)}</output>
                  <label className="speed">
                    <span className="sr-only">Replay speed</span>
                    <select value={speed} onChange={event => setSpeed(Number(event.target.value))}>
                      {[1, 2, 4, 8].map(option => <option key={option} value={option}>{option}×</option>)}
                    </select>
                  </label>
                  <button className="icon-btn" title="Go to start" aria-label="Go to start" onClick={() => seek(0)}><RotateCcw size={15} /></button>
                </div>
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

              <div className="inspect-grid">
                <Depth data={data} tick={tick} active={active} onActive={setActive} />
                <Fills data={data} active={active} onActive={setActive} selected={selected}
                  onSelect={selection => { setSelected(selection); seek(selection.fill.tick) }} onSeek={seek} />
              </div>

              <section className="panel robustness">
                <div className="panel-heading"><h2><Gauge size={17} /> Across seeds</h2>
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
            </> : <section className="panel empty"><ScanLine size={27} /><h2>{busy ? 'Loading the session' : blind ? 'Make a prediction, then run the comparison' : 'Run a comparison to open the replay'}</h2></section>}
          </div>
        </div>
      </>}
      {page === 'library' && <section className="panel standalone">
        <h1>Setup library</h1><p>Saved quote settings and seeds from this browser.</p>
        {!library.length && <p className="empty-table">Save a setup from the workbench to replay it later.</p>}
        {library.map(item => <div className="library-row" key={item.id}>
          <div><strong>{lessons[item.setup.scenario].title}</strong><p>Seed {item.setup.seed} · {new Date(item.savedAt).toLocaleDateString('en-GB')}</p></div>
          <div className="page-actions">
            <button className="secondary small" disabled={busy || batchBusy} onClick={() => load(item)}>Load setup <ArrowRight size={13} /></button>
            <button className="icon-btn" aria-label={'Remove saved setup for seed ' + item.setup.seed} onClick={() => remove(item.id)}><Trash2 size={16} /></button>
          </div>
        </div>)}
      </section>}
      {page === 'guide' && <section className="panel standalone guide">
        <h1>Field guide</h1><p>Definitions for reading the replay and running paired comparisons.</p>
        <dl>
          <div><dt>Reference and half-spread</dt><dd>The reference price comes from the shared synthetic tape. The half-spread is the target distance from that reference on each side before inventory skew.</dd></div>
          <div><dt>Execution priority</dt><dd>The highest bid or lowest ask trades first. Orders with the same price are matched in arrival order. A quote that changes price goes to the back of its new level.</dd></div>
          <div><dt>Markout</dt><dd>For a maker buy, subtract the execution price from the reference two seconds later. For a sell, reverse the subtraction. The session average weights fills by executed quantity and omits fills whose horizon falls after the tape ends.</dd></div>
          <div><dt>Session P&L</dt><dd>Cash plus net inventory marked at the synthetic reference, in tick × unit. Cash includes any configured maker fees. The simulator carries terminal inventory at that reference.</dd></div>
          <div><dt>Comparing seeds</dt><dd>Each seed generates the same incoming flow for both runs. The batch summarizes how often the variant leads in session P&L within this synthetic market model.</dd></div>
        </dl>
      </section>}
    </main>
    <footer><span>Market Making Lab</span><span>Single instrument · Synthetic data · Prices in 0.01 increments</span></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)

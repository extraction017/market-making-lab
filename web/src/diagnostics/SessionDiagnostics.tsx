import { Activity } from 'lucide-react'
import { useState } from 'react'
import { type Comparison, type RunKey } from '../model'
import { Exposure } from './Exposure'
import { DepthHeatmap } from './DepthHeatmap'
import { MarkoutCurve } from './MarkoutCurve'
import { OrderLifecycle } from './OrderLifecycle'
import { PairAudit } from './PairAudit'
import { SignalHistory } from './SignalHistory'
import './diagnostics.css'

const views = ['Order lifecycle', 'Markout curve', 'Exposure and flow', 'Paired audit', 'Quote signals', 'Depth heatmap'] as const
type View = typeof views[number]

export function SessionDiagnostics({ data, tick, onSeek }: { data: Comparison; tick: number; onSeek: (tick: number) => void }) {
  const [view, setView] = useState<View>('Order lifecycle')
  const [run, setRun] = useState<RunKey>('baseline')

  return <section className="panel session-diagnostics" aria-labelledby="diagnostic-title">
    <div className="panel-heading">
      <h2 id="diagnostic-title"><Activity size={17} /> Session diagnostics</h2>
      {view !== 'Markout curve' && view !== 'Paired audit' && <select aria-label="Diagnostics run" value={run}
        onChange={event => setRun(event.target.value as RunKey)}>
        <option value="baseline">Baseline</option><option value="variant">Variant</option>
      </select>}
    </div>
    <div className="diagnostic-tabs" role="group" aria-label="Session diagnostic">
      {views.map(item => <button key={item} type="button" aria-pressed={item === view}
        onClick={() => setView(item)}>{item}</button>)}
    </div>
    {view === 'Order lifecycle' && <OrderLifecycle key={run} data={data} tick={tick} run={run} onSeek={onSeek} />}
    {view === 'Markout curve' && <MarkoutCurve data={data} />}
    {view === 'Exposure and flow' && <Exposure data={data} tick={tick} run={run} onSeek={onSeek} />}
    {view === 'Paired audit' && <PairAudit data={data} tick={tick} onSeek={onSeek} />}
    {view === 'Quote signals' && <SignalHistory data={data} tick={tick} run={run} onSeek={onSeek} />}
    {view === 'Depth heatmap' && <DepthHeatmap data={data} tick={tick} run={run} onSeek={onSeek} />}
  </section>
}

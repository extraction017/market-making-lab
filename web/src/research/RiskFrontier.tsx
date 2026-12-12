import { ArrowDownToLine, ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { download } from '../api'
import { format, type Setup } from '../model'
import { isCloseoutObjective, parameters, resultSetup, type Cell, type FrontierPoint, type ResearchResult } from './model'

function isSame(a: { x: number; y: number }, b: { x: number; y: number }) {
  return a.x === b.x && a.y === b.y
}

function label(point: FrontierPoint, result: ResearchResult) {
  return parameters[result.design.x.parameter].label + ' ' + point.x + ' · ' + parameters[result.design.y.parameter].label + ' ' + point.y
}

function Axis({ ticks, direction }: { ticks: number[]; direction: 'vertical' | 'horizontal' }) {
  return <div className={'frontier-axis ' + direction} aria-hidden="true">
    {ticks.map((tick, index) => <span key={index} style={direction === 'vertical'
      ? { bottom: index / (ticks.length - 1) * 100 + '%' }
      : { left: index / (ticks.length - 1) * 100 + '%' }}>{format(tick, 0)}</span>)}
  </div>
}

function Scatter({ result, frontier, pnlLabel, selected, maximum, onSelect }: {
  result: ResearchResult
  frontier: FrontierPoint[]
  pnlLabel: string
  selected: FrontierPoint
  maximum: number
  onSelect: (point: FrontierPoint) => void
}) {
  const minPnl = Math.min(0, ...frontier.map(point => point.meanPnl))
  const maxPnl = Math.max(0, ...frontier.map(point => point.meanPnl))
  const maxDrawdown = Math.max(1, ...frontier.map(point => point.meanDrawdown))
  const padding = Math.max(1, (maxPnl - minPnl) * .06)
  const x = (n: number) => n / (maxDrawdown * 1.06) * 100
  const bottom = (n: number) => (n - minPnl + padding) / (maxPnl - minPnl + 2 * padding) * 100
  const ticks = (low: number, high: number) => [low, (low + high) / 2, high]

  return <figure className="frontier-figure">
    <figcaption>Mean variant {pnlLabel} vs. mean max drawdown · tick × unit</figcaption>
    <div className="frontier-scatter">
      <Axis ticks={ticks(minPnl - padding, maxPnl + padding)} direction="vertical" />
      <Axis ticks={ticks(0, maxDrawdown * 1.06)} direction="horizontal" />
      <div className="frontier-origin" aria-hidden="true" style={{ bottom: bottom(0) + '%' }} />
      <div className="frontier-budget" aria-hidden="true" style={{ left: Math.min(100, x(maximum)) + '%' }} />
      {[...frontier].sort((a, b) => Number(a.efficient) - Number(b.efficient)).map(point =>
        <button type="button" className={'frontier-dot' + (point.efficient ? ' efficient' : '')
          + (point.meanDrawdown > maximum ? ' beyond' : '')}
          key={point.x + '-' + point.y} tabIndex={isSame(point, selected) ? 0 : -1}
          aria-pressed={isSame(point, selected)} aria-label={label(point, result) + ', mean ' + pnlLabel + ' ' + format(point.meanPnl, 1)
            + ', drawdown ' + format(point.meanDrawdown, 1)}
          title={label(point, result)} onClick={() => onSelect(point)}
          style={{ left: x(point.meanDrawdown) + '%', bottom: bottom(point.meanPnl) + '%' }} />
      )}
    </div>
    <div className="frontier-legend"><span><i /> Efficient trade-off</span><span><i /> Dominated configuration</span><span>Vertical line · risk budget</span></div>
  </figure>
}

export function RiskFrontier({ result, selected, onSelect, onReplay, replayBusy }: {
  result: ResearchResult
  selected: Cell
  onSelect: (cell: Cell) => void
  onReplay: (setup: Setup) => void
  replayBusy: boolean
}) {
  const full = Math.max(1, Math.ceil(Math.max(...result.frontier.map(point => point.meanDrawdown))))
  const [cap, setCap] = useState(full)
  const [useCloseout, setUseCloseout] = useState(() => isCloseoutObjective(result.design.objective))
  const [efficientOnly, setEfficientOnly] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const frontier = useCloseout ? result.closeoutFrontier : result.frontier
  const pnlLabel = useCloseout ? 'closeout P&L' : 'marked P&L'
  const active = frontier.find(point => isSame(point, selected))!
  const eligible = frontier.filter(point => point.meanDrawdown <= cap && (!efficientOnly || point.efficient))
  const preferred = eligible.reduce<FrontierPoint | null>((best, point) => !best || point.meanPnl > best.meanPnl ? point : best, null)
  const choose = (point: FrontierPoint) => {
    const cell = result.cells.find(item => isSame(item, point))
    if (cell) onSelect(cell)
  }

  function csv() {
    const rows = frontier.map(point => [point.x, point.y, point.meanPnl, point.lowerTailPnl,
      point.meanDrawdown, point.meanInventory, point.efficient, point.dominators].join(','))
    download('search-risk-frontier-' + (useCloseout ? 'closeout-' : 'marked-') + result.design.firstSeed + '.csv',
      ['x,y,mean_pnl,tail_pnl,mean_drawdown,mean_peak_inventory,efficient,dominated_by', ...rows].join('\n'), 'text/csv')
  }

  return <section className="panel risk-frontier" aria-labelledby="frontier-heading">
    <div className="panel-heading">
      <h2 id="frontier-heading">Search risk frontier</h2>
      <button className="secondary small" onClick={csv}><ArrowDownToLine size={14} /> Export frontier</button>
    </div>
    <div className="attribution-body">
      <p className="research-note">An efficient point has no search cell with both at least as much mean P&L and at most as much drawdown, with a strict improvement in one.</p>
      <div className="segmented" role="group" aria-label="Frontier P&L measure">
        <button type="button" aria-pressed={!useCloseout} onClick={() => setUseCloseout(false)}>Marked P&L</button>
        <button type="button" aria-pressed={useCloseout} onClick={() => setUseCloseout(true)}>Closeout P&L</button>
      </div>
      <Scatter result={result} frontier={frontier} pnlLabel={pnlLabel} selected={active} maximum={cap} onSelect={choose} />
      <div className="audit-timeline">
        <label htmlFor="frontier-cap">Mean drawdown budget</label>
        <input id="frontier-cap" type="range" min={0} max={full} value={cap} onChange={event => {
          setShowAll(false)
          setCap(Number(event.target.value))
        }} />
        <output>{format(cap, 0)}</output>
      </div>
      <div className="frontier-filter">
        <label><input type="checkbox" checked={efficientOnly} onChange={event => setEfficientOnly(event.target.checked)} /> Efficient points only</label>
        {preferred ? <button className="secondary small" onClick={() => choose(preferred)}>Inspect highest P&L in budget <ArrowRight size={14} /></button>
          : <p className="research-note">No search configuration meets this budget.</p>}
      </div>
      <div className="frontier-focus">
        <div><strong>{label(active, result)}</strong>
          <p>Mean {pnlLabel} {format(active.meanPnl, 1, true)} · Mean drawdown {format(active.meanDrawdown, 1)}
            {' '}· Worst-decile P&L {format(active.lowerTailPnl, 1, true)} · {active.dominators} dominating cells</p>
        </div>
        <button className="secondary small" disabled={replayBusy}
          onClick={() => onReplay(resultSetup(result, selected, result.design.firstSeed))}>Replay first search seed</button>
      </div>
      <div className="table-scroll frontier-table">
        <table>
          <thead><tr><th scope="col">Configuration</th><th scope="col">Mean P&L</th><th scope="col">Mean drawdown</th>
            <th scope="col">Mean peak inventory</th></tr></thead>
          <tbody>{eligible.slice(0, showAll ? eligible.length : 10).map(point => <tr key={point.x + '-' + point.y} className={isSame(point, active) ? 'active-fill' : ''}>
            <td><button className="inspect" aria-pressed={isSame(point, active)} onClick={() => choose(point)}>{label(point, result)}</button></td>
            <td>{format(point.meanPnl, 1, true)}</td><td>{format(point.meanDrawdown, 1)}</td><td>{format(point.meanInventory, 1)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {eligible.length > 10 && <button className="secondary small" onClick={() => setShowAll(current => !current)}>{showAll ? 'Show first 10' : 'Show all ' + eligible.length}</button>}
      <p className="research-note">The frontier uses every search cell. The holdout evaluates the winner under the original search objective and volume threshold.</p>
    </div>
  </section>
}

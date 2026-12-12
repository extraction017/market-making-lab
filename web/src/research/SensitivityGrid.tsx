import { CircleHelp } from 'lucide-react'
import { useId, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import { format } from '../model'
import { metrics, parameters, type Cell, type Metric, type ResearchResult } from './model'

export function SensitivityGrid({ result, selected, metric, onCell, onMetric }: {
  result: ResearchResult
  selected: Cell
  metric: Metric
  onCell: (cell: Cell) => void
  onMetric: (metric: Metric) => void
}) {
  const { xValues, yValues, cells, design } = result
  const metricId = useId()
  const buttons = useRef(new Map<Cell, HTMLButtonElement>())
  const selectedIndex = cells.indexOf(selected)
  const x = parameters[design.x.parameter]
  const y = parameters[design.y.parameter]
  const points = cells.flatMap(cell => cell.search[metric]?.mean ?? [])
  const maxMagnitude = Math.max(0, ...points.map(Math.abs))
  const cellCount = xValues.length

  function move(event: KeyboardEvent, index: number) {
    let target: number
    switch (event.key) {
      case 'ArrowLeft': target = index % cellCount === 0 ? index : index - 1; break
      case 'ArrowRight': target = (index + 1) % cellCount === 0 ? index : index + 1; break
      case 'ArrowUp': target = index - cellCount; break
      case 'ArrowDown': target = index + cellCount; break
      case 'Home': target = index - index % cellCount; break
      case 'End': target = index - index % cellCount + cellCount - 1; break
      default: return
    }
    event.preventDefault()
    const cell = cells[target]
    if (cell) {
      onCell(cell)
      buttons.current.get(cell)?.focus()
    }
  }

  return <section className="panel sensitivity" aria-labelledby="sensitivity-title">
    <div className="panel-heading">
      <h2 id="sensitivity-title">Search sensitivity</h2>
      <label className="matrix-select" htmlFor={metricId}><span className="sr-only">Grid metric</span>
        <select id={metricId} value={metric} onChange={event => onMetric(event.target.value as Metric)}>
          {Object.entries(metrics).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
      </label>
    </div>
    <div className="matrix-body">
      <div className="matrix-top">
        <p>Mean {metrics[metric].label.toLowerCase()} difference per seed</p>
        <span>Variant − Baseline · {metrics[metric].unit}</span>
      </div>
      <div className="matrix-scroll">
        <table className="matrix">
          <caption>{y.label}{y.unit && ' (' + y.unit + ')'} ↓ <span>{x.label}{x.unit && ' (' + x.unit + ')'} →</span></caption>
          <thead><tr><th scope="col" aria-label={y.label} />
            {xValues.map(value => <th key={value} scope="col">{value}</th>)}
          </tr></thead>
          <tbody>{yValues.map((value, row) => <tr key={value}>
            <th scope="row">{value}</th>
            {cells.slice(row * cellCount, (row + 1) * cellCount).map((cell, column) => {
              const difference = cell.search[metric]?.mean ?? null
              const label = format(difference, 1, true)
              const tone = difference === null || difference === 0 ? 'neutral' : difference < 0 ? 'down' : 'up'
              const style = { '--intensity': maxMagnitude && difference !== null ? Math.abs(difference) / maxMagnitude : 0 } as CSSProperties
              const winner = cell.x === result.selected.x && cell.y === result.selected.y
              const index = row * cellCount + column
              return <td key={cell.x}>
                <button type="button" className={'matrix-cell ' + tone + (cell.eligible ? '' : ' below-volume')} style={style}
                  ref={node => { if (node) buttons.current.set(cell, node); else buttons.current.delete(cell) }}
                  tabIndex={index === selectedIndex ? 0 : -1}
                  onKeyDown={event => move(event, index)}
                  aria-pressed={index === selectedIndex}
                  aria-label={label + ', ' + x.label + ' ' + cell.x + ', ' + y.label + ' ' + cell.y
                    + (winner ? ', selected by search' : '') + (cell.eligible ? '' : ', below minimum volume')}
                  onClick={() => onCell(cell)}>
                  {label}{winner && <i aria-hidden="true" />}
                </button>
              </td>
            })}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="matrix-key">
        <span className="matrix-ramp" aria-hidden="true" />
        <span>{format(-maxMagnitude, 1, true)} to {format(maxMagnitude, 1, true)}</span>
        <span className="matrix-winner"><i /> Selected by search</span>
      </div>
      <p className="research-note"><CircleHelp size={15} /> Colors show the sign of the difference. Lower drawdown or peak inventory can be preferable.</p>
      {design.minMeanVolume > 0 && <p className="research-note">Dashed cells missed the minimum filled volume. Selected cell mean is {format(selected.meanVolume)} units.</p>}
    </div>
  </section>
}

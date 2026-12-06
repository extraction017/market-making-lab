import { plotColors } from '../plotColors'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Layers3, MoveHorizontal } from 'lucide-react'
import { format, price, time, type Comparison, type RunKey } from '../model'
import { cellText, depthCell, depthWindow, type DepthMode, type DepthScale, type DepthWindow } from './depthMap'

const modes: DepthMode[] = ['Baseline', 'Variant', 'Difference', 'Strategy orders']
const margin = { left: 50, top: 8, right: 12, bottom: 25 }

interface Grid {
  rows: number
  columns: number
  range: DepthWindow
  cells: ReturnType<typeof depthCell>[]
  maximum: number
}

interface Selection {
  tick: number
  level: number
}

function makeGrid(data: Comparison, range: DepthWindow, mode: DepthMode, run: RunKey): Grid {
  const rows = range.top - range.bottom + 1
  const columns = range.lastTick - range.firstTick + 1
  const cells = new Array<ReturnType<typeof depthCell>>(rows * columns)
  let maximum = 1
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const cell = depthCell(data, range.firstTick + col, range.top - row, mode, run)
      cells[row * columns + col] = cell
      maximum = Math.max(maximum, Math.abs(cell.value ?? 0))
    }
  }
  return { rows, columns, range, cells, maximum }
}

function HeatmapCanvas({ data, grid, mode, scale, selected, onSelect }: {
  data: Comparison
  grid: Grid
  mode: DepthMode
  scale: DepthScale
  selected: Selection
  onSelect: (selection: Selection) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { rows, columns, range, maximum } = grid

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    function draw() {
      if (!canvas || !ctx) return
      const { width, height } = canvas.getBoundingClientRect()
      if (width <= 100 || height <= 75) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(ratio * width)
      canvas.height = Math.round(ratio * height)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      const plotWidth = width - margin.left - margin.right
      const plotHeight = height - margin.top - margin.bottom
      const x = (column: number) => margin.left + column / columns * plotWidth
      const y = (row: number) => margin.top + row / rows * plotHeight
      const intensity = (value: number) => scale === 'sqrt' ? Math.sqrt(Math.abs(value) / maximum) : Math.abs(value) / maximum

      ctx.fillStyle = '#e5e7e7'
      ctx.fillRect(x(0), y(0), plotWidth, plotHeight)
      grid.cells.forEach((value, index) => {
        const row = Math.floor(index / columns), column = index % columns
        if (value.value === 0) return
        if (value.value === null) {
          ctx.fillStyle = (row + column) % 2 === 0 ? '#bec9cd' : '#ccd2d5'
        } else {
          const light = intensity(value.value)
          const warm = mode === 'Difference' ? value.value < 0 : value.side === 'ask'
          ctx.globalAlpha = .13 + .79 * light
          ctx.fillStyle = warm ? plotColors.negative : plotColors.variant
        }
        ctx.fillRect(x(column), y(row), x(column + 1) - x(column) - .25, y(row + 1) - y(row) - .25)
        ctx.globalAlpha = 1
      })

      ctx.save()
      ctx.beginPath()
      ctx.rect(x(0), y(0), plotWidth, plotHeight)
      ctx.clip()
      ctx.lineWidth = 1.3
      ctx.strokeStyle = plotColors.ink
      for (let col = 0; col < columns; col++) {
        const mid = data.baseline.points[range.firstTick + col].reference
        const row = range.top - mid + .5
        ctx.beginPath()
        ctx.moveTo(x(col), y(row))
        ctx.lineTo(x(col + 1), y(row))
        ctx.stroke()
      }
      const col = selected.tick - range.firstTick
      const row = range.top - selected.level
      ctx.strokeStyle = plotColors.baseline
      ctx.lineWidth = 1
      ctx.strokeRect(x(col) + .5, y(row) + .5, plotWidth / columns - 1, plotHeight / rows - 1)
      ctx.restore()

      ctx.font = '10px ui-monospace, Consolas, monospace'
      ctx.fillStyle = plotColors.muted
      ctx.textAlign = 'right'
      for (let i = 0; i <= 4; i++) {
        const row = Math.round(i * (rows - 1) / 4)
        ctx.fillText(price(range.top - row), margin.left - 7, y(row + .5) + 3)
      }
      ctx.textAlign = 'center'
      for (let i = 0; i <= 4; i++) {
        const col = Math.round(i * (columns - 1) / 4)
        ctx.fillText(time(range.firstTick + col, data.tickMs), x(col + .5), height - 7)
      }
    }

    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    draw()
    return () => observer.disconnect()
  }, [columns, data, grid, maximum, mode, range, rows, scale, selected])

  return <canvas className="depth-heatmap" ref={ref} role="img"
    aria-label={mode + ' post-event displayed depth over time and price. Change the event and price in the controls below.'}
    onPointerDown={event => {
      const bounds = event.currentTarget.getBoundingClientRect()
      const col = Math.floor((event.clientX - bounds.left - margin.left) / (bounds.width - margin.left - margin.right) * columns)
      const row = Math.floor((event.clientY - bounds.top - margin.top) / (bounds.height - margin.top - margin.bottom) * rows)
      if (col >= 0 && col < columns && row >= 0 && row < rows) onSelect({ tick: range.firstTick + col, level: range.top - row })
    }} />
}

export function DepthHeatmap({ data, tick, run, onSeek }: { data: Comparison; tick: number; run: RunKey; onSeek: (tick: number) => void }) {
  const [mode, setMode] = useState<DepthMode>('Difference')
  const [scale, setScale] = useState<DepthScale>('sqrt')
  const [width, setWidth] = useState(40)
  const [radius, setRadius] = useState(12)
  const [selected, setSelected] = useState<Selection | null>(null)
  const range = useMemo(() => depthWindow(data, tick, width, radius), [data, tick, width, radius])
  const grid = useMemo(() => makeGrid(data, range, mode, run), [data, range, mode, run])
  const focus = selected?.tick === tick && selected.level <= range.top && selected.level >= range.bottom
    ? selected : { tick, level: data.baseline.points[tick].reference }
  const value = depthCell(data, tick, focus.level, mode, run)

  function choose(choice: Selection) {
    setSelected(choice)
    if (choice.tick !== tick) onSeek(choice.tick)
  }

  return <div className="diagnostic-body depth-map">
    <div className="diagnostic-options">
      <label>Book layer <select value={mode} onChange={event => setMode(event.target.value as DepthMode)}>
        {modes.map(item => <option key={item}>{item}</option>)}
      </select></label>
      <label>Time window <select value={width} onChange={event => setWidth(Number(event.target.value))}>
        {[20, 40, 80, 160].map(value => <option key={value} value={value}>{value} events</option>)}
      </select></label>
      <label>Price range <select value={radius} onChange={event => setRadius(Number(event.target.value))}>
        {[6, 12, 24].map(value => <option key={value} value={value}>±{value} ticks</option>)}
      </select></label>
      <label>Color scale <select value={scale} onChange={event => setScale(event.target.value as DepthScale)}>
        <option value="sqrt">Square root</option><option value="linear">Linear</option>
      </select></label>
    </div>
    <div className="trace-heading"><div><Layers3 size={15} /><strong>Displayed depth after each event</strong></div>
      <span className="diagnostic-caption">{mode === 'Difference' ? 'Variant − Baseline' : mode === 'Strategy orders' ? 'Resting strategy units · ' + run : mode}</span>
    </div>
    <HeatmapCanvas data={data} grid={grid} mode={mode} scale={scale} selected={focus} onSelect={choose} />
    <div className="account-legend">
      <span><i className="depth-teal" />{mode === 'Difference' ? 'More Variant size' : 'Bid size'}</span>
      <span><i className="depth-pink" />{mode === 'Difference' ? 'More Baseline size' : 'Ask size'}</span>
      <span><i className="depth-mid" />Reference</span><span><i className="depth-unknown" />Beyond captured depth</span>
    </div>
    <div className="audit-timeline"><label htmlFor="depth-map-tick">Depth event</label>
      <input id="depth-map-tick" type="range" min={0} max={data.baseline.points.length - 1} value={tick}
        onChange={event => onSeek(Number(event.target.value))} /><output>{time(tick, data.tickMs)}</output>
    </div>
    <div className="audit-timeline"><label htmlFor="depth-map-level">Price level</label>
      <input id="depth-map-level" type="range" min={range.bottom} max={range.top} value={focus.level}
        onChange={event => choose({ tick, level: Number(event.target.value) })} /><output>{price(focus.level)}</output>
    </div>
    <section className="trace-step">
      <h3><MoveHorizontal size={15} /> Selected snapshot cell</h3>
      <dl className="trace-definitions">
        <div><dt>Baseline</dt><dd>{cellText(value.baseline, value.baselineCaptured)}</dd></div>
        <div><dt>Variant</dt><dd>{cellText(value.variant, value.variantCaptured)}</dd></div>
        <div><dt>{mode}</dt><dd>{format(value.value, 0, mode === 'Difference')} units</dd></div>
      </dl>
      <p>Each run records at most five price levels per side. Shading beyond that captured range indicates unknown depth.</p>
    </section>
  </div>
}

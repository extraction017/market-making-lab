import { plotColors } from '../plotColors'
import { useEffect, useRef } from 'react'
import { format } from '../model'

export interface Series {
  name: string
  color: string
  values: (number | null)[]
}

const margins = { left: 48, right: 16, top: 14, bottom: 30 }

export function SeriesCanvas({ series, xValues, xLabels, active, onChange, label }: {
  series: Series[]
  xValues: number[]
  xLabels: string[]
  active: number
  onChange: (index: number) => void
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const end = xValues.at(-1) ?? 0
  const start = xValues[0] ?? 0

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const known = series.flatMap(line => line.values.filter(value => value !== null))
    const high = Math.max(0, ...known)
    const low = Math.min(0, ...known)
    const padding = Math.max((high - low) * .1, 1)

    function draw() {
      if (!canvas || !ctx) return
      const { width, height } = canvas.getBoundingClientRect()
      if (width < 110 || height < 80) return
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      const areaWidth = width - margins.left - margins.right
      const areaHeight = height - margins.top - margins.bottom
      const x = (n: number) => margins.left + (n - start) / (end - start || 1) * areaWidth
      const y = (n: number) => margins.top + (high + padding - n) / (high - low + padding * 2) * areaHeight
      const anchors = [...new Set([high, (high + low) / 2, low, 0])].sort((a, b) => b - a)
      let labelY = -100
      ctx.font = '10px ui-monospace, Consolas, monospace'
      ctx.textAlign = 'right'
      anchors.forEach(value => {
        const row = y(value)
        ctx.strokeStyle = value === 0 ? plotColors.cursor : plotColors.grid
        ctx.fillStyle = plotColors.muted
        ctx.beginPath()
        ctx.moveTo(margins.left, row)
        ctx.lineTo(width - margins.right, row)
        ctx.stroke()
        if (row - labelY > 13) {
          ctx.fillText(format(value, Math.abs(value) < 10 ? 1 : 0), margins.left - 7, row + 3)
          labelY = row
        }
      })

      ctx.textAlign = 'center'
      ctx.fillStyle = plotColors.muted
      let labelX = -100
      xValues.forEach((value, index) => {
        const at = x(value)
        if (xLabels[index] && (at - labelX > 35 || index === xValues.length - 1) && (x(end) - at > 32 || value === end)) {
          ctx.fillText(xLabels[index], at, height - 7)
          labelX = at
        }
      })

      const currentX = x(xValues[active] ?? start)
      ctx.strokeStyle = plotColors.cursor
      ctx.setLineDash([4, 3])
      ctx.beginPath()
      ctx.moveTo(currentX, margins.top)
      ctx.lineTo(currentX, margins.top + areaHeight)
      ctx.stroke()
      ctx.setLineDash([])

      series.forEach(line => {
        ctx.strokeStyle = line.color
        ctx.lineWidth = 2
        ctx.beginPath()
        let open = false
        line.values.forEach((value, index) => {
          if (value === null) open = false
          else {
            const at = x(xValues[index])
            if (open) ctx.lineTo(at, y(value))
            else ctx.moveTo(at, y(value))
            open = true
          }
        })
        ctx.stroke()
        const chosen = line.values[active]
        if (chosen !== null && chosen !== undefined) {
          ctx.fillStyle = line.color
          ctx.beginPath()
          ctx.arc(currentX, y(chosen), 4, 0, Math.PI * 2)
          ctx.fill()
        }
      })
    }

    const resize = new ResizeObserver(draw)
    resize.observe(canvas)
    draw()
    return () => resize.disconnect()
  }, [active, end, series, start, xLabels, xValues])

  return <canvas className="diagnostic-plot" ref={ref} role="img" aria-label={label}
    onPointerDown={event => {
      const bounds = event.currentTarget.getBoundingClientRect()
      const fraction = (event.clientX - bounds.left - margins.left) / (bounds.width - margins.left - margins.right)
      const position = start + fraction * (end - start)
      const nearest = xValues.reduce((best, value, index) => Math.abs(position - value) < Math.abs(position - xValues[best]) ? index : best, 0)
      onChange(nearest)
    }} />
}

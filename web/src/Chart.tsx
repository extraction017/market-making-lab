import { useEffect, useRef } from 'react'
import { format, type Comparison, type Mode } from './model'

const MARGIN = { left: 49, right: 16, top: 16, bottom: 30 }
const COLORS = { a: '#a694ff', b: '#4dd6b6', grid: '#292b3c', muted: '#888ba3' }

interface Props {
  data: Comparison
  mode: Mode
  tick: number
  onSeek: (tick: number) => void
}

export function Chart({ data, mode, tick, onSeek }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = data.baseline.points.length - 1
  const track = mode === 'reference' ? 'reference' : mode

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return

    const a = data.baseline.points.map(point => point[track])
    const b = data.variant.points.map(point => point[track])
    const min = Math.min(...a, ...b)
    const max = Math.max(...a, ...b)
    const pad = Math.max((max - min) * .10, 1)
    const low = min - pad
    const high = max + pad

    function draw(width: number, height: number) {
      if (!element || !ctx || width < 100 || height < 80) return
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      if (element.width !== Math.round(width * scale) || element.height !== Math.round(height * scale)) {
        element.width = Math.round(width * scale)
        element.height = Math.round(height * scale)
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const plotWidth = width - MARGIN.left - MARGIN.right
      const plotHeight = height - MARGIN.top - MARGIN.bottom
      const x = (index: number) => MARGIN.left + index / last * plotWidth
      const y = (value: number) => MARGIN.top + (high - value) / (high - low) * plotHeight
      const bottom = height - MARGIN.bottom

      ctx.font = '10px ui-monospace, monospace'
      ctx.fillStyle = COLORS.muted
      ctx.strokeStyle = COLORS.grid
      ctx.lineWidth = 1
      ctx.textAlign = 'right'
      for (let i = 0; i <= 4; i++) {
        const value = low + (high - low) * i / 4
        const at = y(value)
        ctx.beginPath()
        ctx.moveTo(MARGIN.left, at)
        ctx.lineTo(width - MARGIN.right, at)
        ctx.stroke()
        ctx.fillText(mode === 'reference' ? (value / 100).toFixed(2) : format(value, 0), MARGIN.left - 8, at + 3)
      }

      ctx.textAlign = 'center'
      for (let i = 0; i <= 4; i++) {
        const at = x(last * i / 4)
        ctx.fillText(Math.round(last * data.tickMs * i / 4000) + 's', at, height - 8)
      }

      function line(values: number[], color: string, alpha: number) {
        if (!ctx) return
        ctx.globalAlpha = alpha
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.lineJoin = 'round'
        ctx.beginPath()
        values.forEach((value, index) => {
          if (index === 0) ctx.moveTo(x(index), y(value))
          else ctx.lineTo(x(index), y(value))
        })
        ctx.stroke()
        ctx.globalAlpha = 1
      }

      const gradient = ctx.createLinearGradient(0, MARGIN.top, 0, bottom)
      gradient.addColorStop(0, '#9d84fa38')
      gradient.addColorStop(1, '#9d84fa02')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.moveTo(x(0), bottom)
      a.forEach((value, index) => ctx.lineTo(x(index), y(value)))
      ctx.lineTo(x(last), bottom)
      ctx.closePath()
      ctx.fill()
      line(a, COLORS.a, 1)
      if (mode !== 'reference') line(b, COLORS.b, 1)

      const cursor = x(tick)
      ctx.strokeStyle = '#d7cfff'
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(cursor, MARGIN.top)
      ctx.lineTo(cursor, bottom)
      ctx.stroke()
      ctx.setLineDash([])
      const markers = mode === 'reference' ? [[a[tick], COLORS.a]] : [[a[tick], COLORS.a], [b[tick], COLORS.b]]
      for (const [value, color] of markers) {
        ctx.fillStyle = String(color)
        ctx.beginPath()
        ctx.arc(cursor, y(Number(value)), 4, 0, 2 * Math.PI)
        ctx.fill()
      }
    }

    const render = () => draw(element.clientWidth, element.clientHeight)
    const resize = new ResizeObserver(render)
    resize.observe(element)
    render()
    return () => resize.disconnect()
  }, [data, last, mode, tick, track])

  return <canvas
    className="plot"
    ref={canvas}
    role="img"
    aria-label={mode === 'reference' ? 'Market reference price over the session' : 'Baseline and variant compared over the session'}
    onPointerDown={(event) => {
      const rect = event.currentTarget.getBoundingClientRect()
      const progress = (event.clientX - rect.left - MARGIN.left) / (rect.width - MARGIN.left - MARGIN.right)
      onSeek(Math.round(Math.min(1, Math.max(0, progress)) * last))
    }}
  />
}

import { useLayoutEffect, useRef, type PointerEvent } from 'react'
import { format, type Comparison, type Fill, type Mode } from './model'

const MARGIN = { left: 49, right: 16, top: 16, bottom: 30 }

interface Props {
  data: Comparison
  mode: Mode
  tick: number
  fill?: Fill
  onSeek: (tick: number) => void
}

export function Chart({ data, mode, tick, fill, onSeek }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawCursor = useRef<((tick: number) => void) | null>(null)
  const last = data.baseline.points.length - 1
  const track = mode === 'reference' ? 'reference' : mode

  useLayoutEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    const style = getComputedStyle(element)
    const baseline = style.getPropertyValue('--screen-a').trim()
    const variant = style.getPropertyValue('--screen-b').trim()
    const grid = style.getPropertyValue('--screen-grid').trim()
    const muted = style.getPropertyValue('--inverse-muted').trim()
    const cursorInk = style.getPropertyValue('--brass').trim()

    const a = data.baseline.points.map(point => point[track])
    const b = data.variant.points.map(point => point[track])
    const min = Math.min(...a, ...b)
    const max = Math.max(...a, ...b)
    const pad = Math.max((max - min) * .10, 1)
    const low = min - pad
    const high = max + pad

    let activeTick = 0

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

      ctx.font = '11px ui-monospace, monospace'
      ctx.fillStyle = muted
      ctx.strokeStyle = grid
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

      function line(values: number[], color: string, dash: number[] = []) {
        if (!ctx) return
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.lineJoin = 'round'
        ctx.setLineDash(dash)
        ctx.beginPath()
        values.forEach((value, index) => {
          if (index === 0) ctx.moveTo(x(index), y(value))
          else {
            if (mode === 'reference') ctx.lineTo(x(index), y(values[index - 1]))
            ctx.lineTo(x(index), y(value))
          }
        })
        ctx.stroke()
        ctx.setLineDash([])
      }

      line(a, baseline)
      if (mode !== 'reference') line(b, variant, [5, 3])

      if (fill) {
        const eventX = x(fill.tick)
        const markerY = MARGIN.top + 6
        ctx.fillStyle = cursorInk
        ctx.beginPath()
        ctx.moveTo(eventX, markerY - 5)
        ctx.lineTo(eventX + 5, markerY)
        ctx.lineTo(eventX, markerY + 5)
        ctx.lineTo(eventX - 5, markerY)
        ctx.closePath()
        ctx.fill()
      }

      const cursor = x(activeTick)
      ctx.strokeStyle = cursorInk
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(cursor, MARGIN.top)
      ctx.lineTo(cursor, bottom)
      ctx.stroke()
      ctx.setLineDash([])
      const markers: [number, string][] = [[a[activeTick], baseline]]
      if (mode !== 'reference') markers.push([b[activeTick], variant])
      for (const [value, color] of markers) {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(cursor, y(value), 4, 0, 2 * Math.PI)
        ctx.fill()
      }
    }

    const render = () => draw(element.clientWidth, element.clientHeight)
    drawCursor.current = next => {
      activeTick = next
      render()
    }
    const resize = new ResizeObserver(render)
    resize.observe(element)
    return () => { resize.disconnect(); drawCursor.current = null }
  }, [data, fill, last, mode, track])

  useLayoutEffect(() => { drawCursor.current?.(tick) }, [data, fill, mode, tick])

  function seekAt(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const progress = (event.clientX - rect.left - MARGIN.left) / (rect.width - MARGIN.left - MARGIN.right)
    onSeek(Math.round(Math.min(1, Math.max(0, progress)) * last))
  }

  return <canvas
    className="plot"
    ref={canvas}
    role="img"
    aria-label={mode === 'reference' ? 'Market reference price over the session' : 'Baseline and variant compared over the session'}
    onPointerDown={(event) => {
      if (event.button !== 0 || event.pointerType === 'touch') return
      event.currentTarget.setPointerCapture(event.pointerId)
      seekAt(event)
    }}
    onPointerMove={event => {
      if (event.currentTarget.hasPointerCapture(event.pointerId) && event.pointerType !== 'touch') seekAt(event)
    }}
    onPointerUp={event => { if (event.pointerType === 'touch') seekAt(event) }}
  />
}

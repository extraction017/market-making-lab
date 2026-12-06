import { useLayoutEffect, useRef } from 'react'
import { price, time, type Point } from '../model'

interface Props {
  points: Point[]
  position: number
  pulse: number | null
  tickMs: number
  endTick: number
  eventTick: number
  fillPrice: number
}

export function ReferencePreview({ points, position, pulse, tickMs, endTick, eventTick, fillPrice }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const drawFrame = useRef<((position: number, pulse: number | null) => void) | null>(null)
  const tick = Math.floor(position)

  useLayoutEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const style = getComputedStyle(canvas)
    const ink = style.getPropertyValue('--hero-ink').trim()
    const muted = style.getPropertyValue('--hero-muted').trim()
    const rule = style.getPropertyValue('--hero-rule').trim()
    const fillInk = style.getPropertyValue('--fill-ink').trim()
    const trace = style.getPropertyValue('--trace-ink').trim()
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    const pad = { left: 47, top: 16, right: 24, bottom: 28 }
    const references = points.slice(0, endTick + 1).map(point => point.reference)
    const lower = Math.min(fillPrice, ...references) - 2
    const upper = Math.max(fillPrice, ...references) + 2
    const guides = [...new Set([Math.min(...references), Math.max(...references), fillPrice])].sort((a, b) => a - b)
    let activePosition = 0
    let activePulse: number | null = null
    let width = 0
    let height = 0

    function draw() {
      if (!canvas || !ctx) return
      if (width < 100 || height < 80) return
      ctx.clearRect(0, 0, width, height)
      const step = Math.floor(activePosition)
      const position = reducedMotion.matches ? step : activePosition
      const x = (n: number) => pad.left + n / endTick * (width - pad.left - pad.right)
      const y = (value: number) => pad.top + (upper - value) / (upper - lower) * (height - pad.top - pad.bottom)
      const floor = height - pad.bottom
      const mark = references[step]
      ctx.lineWidth = 1

      ctx.font = '11px ui-monospace, Consolas, monospace'
      ctx.textAlign = 'right'
      ctx.strokeStyle = rule
      ctx.fillStyle = muted
      guides.forEach((value, i) => {
        const at = y(value)
        const labeled = i === 0 || Math.abs(y(guides[i - 1]) - at) >= 14
        ctx.beginPath()
        ctx.moveTo(pad.left, at)
        ctx.lineTo(width - pad.right, at)
        ctx.stroke()
        if (labeled) ctx.fillText(price(value), pad.left - 7, at + 3)
      })

      for (const index of [0, Math.round(eventTick / 2), eventTick, Math.round((endTick + eventTick) / 2), endTick]) {
        const at = x(index)
        ctx.beginPath()
        ctx.moveTo(at, pad.top)
        ctx.lineTo(at, floor + 4)
        ctx.stroke()
        ctx.textAlign = index === 0 ? 'left' : index === endTick ? 'right' : 'center'
        ctx.fillText(time(index, tickMs).replace('.00', ''), x(index), height - 7)
      }

      ctx.strokeStyle = trace
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(x(0), y(references[0]))
      for (let index = 1; index <= step; index++) {
        ctx.lineTo(x(index), y(references[index - 1]))
        ctx.lineTo(x(index), y(references[index]))
      }
      ctx.lineTo(x(position), y(mark))
      ctx.stroke()
      ctx.lineTo(x(position), floor)
      ctx.lineTo(x(0), floor)
      ctx.closePath()
      ctx.fillStyle = trace
      ctx.globalAlpha = .07
      ctx.fill()
      ctx.globalAlpha = 1

      ctx.lineWidth = 1
      ctx.strokeStyle = rule
      ctx.beginPath()
      ctx.moveTo(x(position), pad.top)
      ctx.lineTo(x(position), floor)
      ctx.stroke()

      if (step >= eventTick) {
        ctx.lineWidth = 1.5
        ctx.strokeStyle = fillInk
        ctx.setLineDash([5, 5])
        ctx.beginPath()
        ctx.moveTo(x(eventTick), y(fillPrice))
        ctx.lineTo(x(position), y(fillPrice))
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = fillInk
        ctx.beginPath()
        ctx.arc(x(eventTick), y(fillPrice), 5, 0, 2 * Math.PI)
        ctx.fill()

        if (activePulse !== null && !reducedMotion.matches) {
          ctx.globalAlpha = .75 * (1 - activePulse)
          ctx.beginPath()
          ctx.arc(x(eventTick), y(fillPrice), 6 + 23 * activePulse, 0, 2 * Math.PI)
          ctx.stroke()
          ctx.globalAlpha = 1
        }
      }
      if (step > eventTick && mark !== fillPrice) {
        const measureX = x(position) + 14
        ctx.beginPath()
        ctx.moveTo(measureX - 4, y(fillPrice))
        ctx.lineTo(measureX, y(fillPrice))
        ctx.lineTo(measureX, y(mark))
        ctx.lineTo(measureX - 4, y(mark))
        ctx.stroke()
      }
      ctx.fillStyle = ink
      ctx.beginPath()
      ctx.arc(x(position), y(mark), 5, 0, 2 * Math.PI)
      ctx.fill()
    }

    function resize() {
      if (!canvas || !ctx) return
      const bounds = canvas.getBoundingClientRect()
      width = bounds.width
      height = bounds.height
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      draw()
    }

    drawFrame.current = (next, pulse) => {
      activePosition = next
      activePulse = pulse
      draw()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    return () => { observer.disconnect(); drawFrame.current = null }
  }, [endTick, eventTick, fillPrice, points, tickMs])

  useLayoutEffect(() => { drawFrame.current?.(position, pulse) }, [position, pulse])

  return <canvas ref={ref} className="story-canvas" role="img"
    aria-label={'Synthetic reference at ' + time(tick, tickMs) + ' is ' + price(points[tick].reference)
      + (tick >= eventTick ? '. Maker fill price ' + price(fillPrice) + '.' : '. No maker fill yet.')} />
}

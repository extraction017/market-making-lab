import { useEffect, useRef } from 'react'
import { price, time, type Point } from '../model'

interface Props {
  points: Point[]
  tick: number
  tickMs: number
  eventTick: number
  fillPrice: number
}

export function ReferencePreview({ points, tick, tickMs, eventTick, fillPrice }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    function draw() {
      if (!canvas || !ctx) return
      const { width, height } = canvas.getBoundingClientRect()
      if (width < 100 || height < 80) return
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      const axisFont = '11px ui-monospace, Consolas, monospace'
      const pad = { left: 49, top: 14, right: 16, bottom: 30 }
      const end = points.at(-1)!.tick
      const references = points.map(point => point.reference)
      const lower = Math.min(fillPrice, ...references) - 2
      const upper = Math.max(fillPrice, ...references) + 2
      const x = (n: number) => pad.left + n / end * (width - pad.left - pad.right)
      const y = (value: number) => pad.top + (upper - value) / (upper - lower) * (height - pad.top - pad.bottom)
      const floor = height - pad.bottom
      const mark = points[tick].reference
      const guides = [...new Set([Math.min(...references), Math.max(...references), fillPrice])].sort((a, b) => a - b)

      ctx.font = axisFont
      ctx.textAlign = 'right'
      guides.forEach((value, i) => {
        const at = y(value)
        const labeled = i === 0 || Math.abs(y(guides[i - 1]) - at) >= 14
        ctx.strokeStyle = '#28383a'
        ctx.fillStyle = '#92a0a4'
        ctx.beginPath()
        ctx.moveTo(pad.left, at)
        ctx.lineTo(width - pad.right, at)
        ctx.stroke()
        if (labeled) ctx.fillText(price(value), pad.left - 7, at + 3)
      })

      ctx.textAlign = 'center'
      ctx.fillStyle = '#92a0a4'
      for (const index of [0, eventTick, end]) {
        ctx.fillText(time(index, tickMs).replace('.00', ''), x(index), height - 7)
      }

      const area = ctx.createLinearGradient(0, pad.top, 0, floor)
      area.addColorStop(0, '#d7ec9c2e')
      area.addColorStop(1, '#d7ec9c00')
      ctx.fillStyle = area
      ctx.beginPath()
      ctx.moveTo(x(0), floor)
      ctx.lineTo(x(0), y(references[0]))
      points.slice(1).forEach(point => {
        ctx.lineTo(x(point.tick), y(references[point.tick - 1]))
        ctx.lineTo(x(point.tick), y(point.reference))
      })
      ctx.lineTo(x(end), floor)
      ctx.closePath()
      ctx.fill()

      ctx.strokeStyle = '#d7ec9c'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x(0), y(references[0]))
      points.slice(1).forEach(point => {
        ctx.lineTo(x(point.tick), y(references[point.tick - 1]))
        ctx.lineTo(x(point.tick), y(point.reference))
      })
      ctx.stroke()
      ctx.lineWidth = 1
      ctx.strokeStyle = '#b7a3ff'
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(x(eventTick), y(fillPrice))
      ctx.lineTo(x(end), y(fillPrice))
      ctx.stroke()
      ctx.setLineDash([])

      ctx.strokeStyle = '#d7ec9c70'
      ctx.beginPath()
      ctx.moveTo(x(tick), pad.top)
      ctx.lineTo(x(tick), floor)
      ctx.stroke()
      ctx.fillStyle = '#b7a3ff'
      ctx.beginPath()
      ctx.arc(x(eventTick), y(fillPrice), 4, 0, 2 * Math.PI)
      ctx.fill()
      ctx.fillStyle = '#e9f4ce'
      ctx.beginPath()
      ctx.arc(x(tick), y(mark), 5, 0, 2 * Math.PI)
      ctx.fill()
    }

    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    draw()
    return () => observer.disconnect()
  }, [eventTick, fillPrice, points, tick, tickMs])

  return <canvas ref={ref} className="story-canvas" role="img"
    aria-label={'Synthetic reference at ' + time(tick, tickMs) + ' is ' + price(points[tick].reference) + '. Maker fill price ' + price(fillPrice) + '.'} />
}

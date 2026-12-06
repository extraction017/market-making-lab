import { plotColors } from '../plotColors'
import { useEffect, useMemo, useRef, useState } from 'react'
import { clockText, minute, newYorkDate, second, usd, type StockTape } from './tape'
import { type ReplayPosition } from './clock'

const views = [
  { key: '15s', name: '15 sec', length: 15 * second },
  { key: '5m', name: '5 min', length: 5 * minute },
  { key: '30m', name: '30 min', length: 30 * minute },
  { key: 'session', name: 'Session', length: 0 },
  { key: 'tape', name: 'Full tape', length: 0 },
] as const
type View = typeof views[number]['key']
const margin = { left: 67, right: 12, top: 16, bottom: 30 }
const colors = { bid: plotColors.variant, ask: plotColors.negative, price: plotColors.reference, cursor: plotColors.cursor }

interface Sample {
  stamp: number
  segment: number
  bid: number
  ask: number
  price: number
}

interface Props {
  tape: StockTape
  cursor: ReplayPosition
  onSeek: (stamp: number) => void
}

function frame(tape: StockTape, stamp: number, view: View) {
  if (view === 'tape') return { from: tape.start, to: tape.end }
  const session = tape.sessionAt(stamp)
    ?? tape.header.sessions.filter(item => item.open <= stamp).at(-1)
    ?? tape.header.sessions[0]
  if (view === 'session') return { from: session.open, to: Math.min(session.close, tape.end) }
  const length = views.find(item => item.key === view)!.length
  const anchor = Math.min(stamp, session.close - 1)
  const from = session.open + Math.floor(Math.max(0, anchor - session.open) / length) * length
  return { from, to: Math.min(from + length, session.close, tape.end) }
}

function sample(tape: StockTape, stamp: number, index: number): Sample {
  const session = tape.sessionAt(stamp)
  const quote = session ? tape.quoteAt(index, session.open) : null
  const trade = session ? tape.tradeAt(index, session.open) : null
  return { stamp, segment: session?.open ?? -1, bid: quote?.price ?? 0, ask: quote?.ask ?? 0, price: trade?.price ?? 0 }
}

export function StockChart({ tape, cursor, onSeek }: Props) {
  const [view, setView] = useState<View>('30m')
  const canvas = useRef<HTMLCanvasElement>(null)
  const { from, to } = frame(tape, cursor.stamp, view)
  const samples = useMemo(() => Array.from({ length: 361 }, (_, i) => {
    const stamp = Math.round(from + (to - from) * i / 360)
    return sample(tape, stamp, tape.at(stamp))
  }), [from, tape, to])

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    const visible = samples.filter(point => point.stamp < cursor.stamp)
    const focused = sample(tape, cursor.stamp, cursor.index)
    if (cursor.stamp >= from && cursor.stamp <= to) visible.push(focused)
    const prices = visible.flatMap(point => [point.bid, point.ask, point.price]).filter(price => price > 0)
    const min = prices.length ? Math.min(...prices) : 0
    const max = prices.length ? Math.max(...prices) : 1
    const padding = Math.max(.02, (max - min) * .1)
    const low = min - padding
    const high = max + padding

    function draw() {
      if (!element || !ctx || element.clientWidth < 100 || element.clientHeight < 70) return
      const { clientWidth: width, clientHeight: height } = element
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const pixelsWide = Math.round(width * ratio)
      const pixelsHigh = Math.round(height * ratio)
      if (element.width !== pixelsWide || element.height !== pixelsHigh) {
        element.width = pixelsWide
        element.height = pixelsHigh
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const plotWidth = width - margin.left - margin.right
      const plotHeight = height - margin.top - margin.bottom
      const x = (stamp: number) => margin.left + ((stamp - from) / Math.max(1, to - from)) * plotWidth
      const y = (price: number) => margin.top + (high - price) / (high - low) * plotHeight
      const ticks = width < 500 ? 2 : 4
      ctx.font = '10px ui-monospace, monospace'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 1
      for (let i = 0; i <= 4; i++) {
        const price = low + (high - low) * i / 4
        ctx.strokeStyle = plotColors.grid
        ctx.beginPath()
        ctx.moveTo(margin.left, y(price))
        ctx.lineTo(width - margin.right, y(price))
        ctx.stroke()
        if (prices.length) {
          ctx.fillStyle = plotColors.muted
          ctx.fillText(usd(price), margin.left - 7, y(price))
        }
      }
      ctx.fillStyle = plotColors.muted
      for (let i = 0; i <= ticks; i++) {
        const stamp = from + (to - from) * i / ticks
        const label = view === 'tape' ? newYorkDate(stamp).slice(5) : clockText(stamp).slice(0, view === '15s' ? 8 : 5)
        ctx.textAlign = i === 0 ? 'left' : i === ticks ? 'right' : 'center'
        ctx.fillText(label, x(stamp), height - 11)
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(margin.left, margin.top, plotWidth, plotHeight)
      ctx.clip()
      for (const field of ['bid', 'ask', 'price'] as const) {
        ctx.lineWidth = field === 'price' ? 1.8 : 1.15
        ctx.strokeStyle = colors[field]
        ctx.beginPath()
        let previous: Sample | undefined
        for (const current of visible) {
          if (current[field] > 0) {
            if (previous?.segment === current.segment && previous[field] > 0) {
              ctx.lineTo(x(current.stamp), y(previous[field]))
              ctx.lineTo(x(current.stamp), y(current[field]))
            } else {
              ctx.moveTo(x(current.stamp), y(current[field]))
            }
          }
          previous = current
        }
        ctx.stroke()
        if (focused[field] > 0) {
          ctx.fillStyle = colors[field]
          ctx.beginPath()
          ctx.arc(x(cursor.stamp), y(focused[field]), 2.5, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.lineWidth = 1
      ctx.strokeStyle = colors.cursor
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(x(cursor.stamp), margin.top)
      ctx.lineTo(x(cursor.stamp), height - margin.bottom)
      ctx.stroke()
      ctx.restore()
      if (!prices.length) {
        ctx.fillStyle = plotColors.muted
        ctx.textAlign = 'center'
        ctx.fillText('Awaiting the first market event in this window', width / 2, height / 2)
      }
    }

    const observer = new ResizeObserver(draw)
    observer.observe(element)
    draw()
    return () => observer.disconnect()
  }, [cursor.index, cursor.stamp, from, samples, tape, to, view])

  return <section className="stock-chart" aria-labelledby="stock-chart-heading">
    <div className="stock-section-heading">
      <h3 id="stock-chart-heading">Market prices</h3>
      <div className="segmented" role="group" aria-label="Price chart window">
        {views.map(item => <button key={item.key} type="button" aria-pressed={view === item.key}
          onClick={() => setView(item.key)}>{item.name}</button>)}
      </div>
    </div>
    <div className="stock-chart-legend">
      <span><i style={{ background: colors.bid }} /> Best bid</span>
      <span><i style={{ background: colors.ask }} /> Best ask</span>
      <span><i style={{ background: colors.price }} /> Last trade</span>
      <span>USD · ET</span>
    </div>
    <canvas className="stock-price-canvas" ref={canvas} role="img"
      aria-label="Best bid, ask and last trade up to the replay cursor. Use the timeline for keyboard navigation."
      onPointerDown={event => {
        const bounds = event.currentTarget.getBoundingClientRect()
        const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left - margin.left) / (bounds.width - margin.left - margin.right)))
        onSeek(from + fraction * (to - from))
      }} />
  </section>
}

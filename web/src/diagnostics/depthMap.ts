import { type Comparison, type Level, type Point, type RunKey } from '../model'

export type DepthMode = 'Baseline' | 'Variant' | 'Difference' | 'Strategy orders'
export type DepthScale = 'sqrt' | 'linear'

export interface SnapshotCell {
  baseline: Level | null
  variant: Level | null
  baselineCaptured: boolean
  variantCaptured: boolean
  value: number | null
  side: 'bid' | 'ask' | null
}

interface Observed {
  level: Level | null
  side: 'bid' | 'ask' | null
  captured: boolean
}

const missing: Observed = { level: null, side: null, captured: false }
const visibleEmpty: Observed = { level: null, side: null, captured: true }

function atPrice(point: Point, price: number): Observed {
  const bid = point.bids.find(level => level.price === price)
  if (bid) return { level: bid, captured: true, side: 'bid' }
  const ask = point.asks.find(level => level.price === price)
  if (ask) return { level: ask, captured: true, side: 'ask' }
  const farBid = point.bids.at(-1)?.price ?? price
  const farAsk = point.asks.at(-1)?.price ?? price
  return (point.bids.length >= 5 && price < farBid) || (point.asks.length >= 5 && price > farAsk)
    ? missing : visibleEmpty
}

export function depthCell(data: Comparison, tick: number, price: number, mode: DepthMode, ownRun: RunKey): SnapshotCell {
  const baseline = atPrice(data.baseline.points[tick], price)
  const variant = atPrice(data.variant.points[tick], price)
  const a = baseline.level?.size ?? 0
  const b = variant.level?.size ?? 0
  const selected = mode === 'Variant' || (mode === 'Strategy orders' && ownRun === 'variant') ? variant : baseline
  const value = mode === 'Difference' ? baseline.captured && variant.captured ? b - a : null
    : !selected.captured ? null
      : mode === 'Strategy orders' ? selected.level?.ownSize ?? 0 : selected.level?.size ?? 0
  return { baseline: baseline.level, variant: variant.level, baselineCaptured: baseline.captured,
    variantCaptured: variant.captured, value, side: selected.side }
}

export interface DepthWindow {
  firstTick: number
  lastTick: number
  top: number
  bottom: number
}

export function depthWindow(data: Comparison, tick: number, width: number, range: number): DepthWindow {
  const last = data.baseline.points.length - 1
  const firstTick = Math.max(0, Math.min(last - width + 1, tick - Math.floor(width / 2)))
  const lastTick = Math.min(last, firstTick + width - 1)
  const mid = data.baseline.points[tick].reference
  return { firstTick, lastTick, top: mid + range, bottom: mid - range }
}

export function cellText(level: Level | null, captured: boolean) {
  return captured ? (level ? level.size + ' total · ' + level.ownSize + ' own' : '0 displayed') : 'Beyond captured depth'
}

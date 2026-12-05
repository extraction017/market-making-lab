import { quoteKind, regularTradeKind, validQuote, type StockEvent, type StockTape } from './tape'

export interface Policy {
  halfSpread: number
  size: number
  latency: number
  cap: number
  fee: number
}

export interface RunTrace {
  equity: Float64Array
  inventory: Int32Array
  bids: Int32Array
  asks: Int32Array
  fills: { indices: Int32Array; sizes: Int32Array; prices: Int32Array }
}

export interface PairedTrace {
  baseline: RunTrace
  variant: RunTrace
}

interface Resting {
  cents: number
  units: number
}

interface Decision {
  due: number
  bid: number
  ask: number
}

const flat: Resting = { cents: 0, units: 0 }

export const policyFields = [
  { key: 'halfSpread', label: 'Half-spread', units: '¢', min: 1, max: 100 },
  { key: 'size', label: 'Quote size', units: 'shares', min: 1, max: 500 },
  { key: 'latency', label: 'Quote delay', units: 'ms', min: 0, max: 5000 },
  { key: 'cap', label: 'Position limit', units: 'shares', min: 1, max: 5000 },
  { key: 'fee', label: 'Maker fee', units: 'bps', min: 0, max: 20 },
] as const

export function validPolicy(policy: Policy) {
  return policyFields.every(field => Number.isInteger(policy[field.key])
    && policy[field.key] >= field.min && policy[field.key] <= field.max)
}

function activeQuote(current: Resting, cents: number, capacity: number): Resting {
  if (cents <= 0 || capacity <= 0) return flat
  if (current.cents === cents) return { cents, units: Math.min(current.units, capacity) }
  return { cents, units: capacity }
}

function bestTargets(event: StockEvent, policy: Policy): Decision {
  const midCents = (event.price + event.ask) * 50
  return {
    due: event.stamp + policy.latency * 1000,
    bid: Math.floor(midCents - policy.halfSpread + 1e-8),
    ask: Math.ceil(midCents + policy.halfSpread - 1e-8),
  }
}

export function simulate(tape: StockTape, policy: Policy, onProgress?: (fraction: number) => void): RunTrace {
  if (!validPolicy(policy)) throw new Error('Review the quote settings before running the comparison.')
  const count = tape.header.events
  const equity = new Float64Array(count)
  const inventory = new Int32Array(count)
  const bids = new Int32Array(count)
  const asks = new Int32Array(count)
  const fillIndices: number[] = []
  const fillSizes: number[] = []
  const fillPrices: number[] = []
  let quote: StockEvent | null = null
  let session = -1
  let cash = 0
  let position = 0
  let lastMid: number | null = null
  let bid = flat
  let ask = flat
  let pending: Decision[] = []
  let head = 0

  function resetBook() {
    quote = null
    bid = flat
    ask = flat
    pending = []
    head = 0
  }

  function deliver(stamp: number) {
    while (head < pending.length && pending[head].due <= stamp) {
      const desired = pending[head++]
      if (quote) {
        const buy = desired.bid / 100 < quote.ask ? desired.bid : 0
        const sell = desired.ask / 100 > quote.price ? desired.ask : 0
        bid = activeQuote(bid, buy, Math.min(policy.size, policy.cap - position))
        ask = activeQuote(ask, sell, Math.min(policy.size, policy.cap + position))
      }
    }
    if (head > 512 && head * 2 >= pending.length) {
      pending = pending.slice(head)
      head = 0
    }
  }

  function fill(into: Resting, signedSize: number, index: number) {
    const execution = into.cents / 100
    position += signedSize
    cash -= signedSize * execution + Math.abs(signedSize) * execution * policy.fee / 10_000
    fillIndices.push(index)
    fillSizes.push(signedSize)
    fillPrices.push(into.cents)
    const remaining = into.units - Math.abs(signedSize)
    return remaining ? { cents: into.cents, units: remaining } : flat
  }

  for (let index = 0; index < count; index++) {
    const event = tape.event(index)
    while (session + 1 < tape.header.sessions.length && event.stamp >= tape.header.sessions[session + 1].open) {
      session++
      resetBook()
    }
    // Older decisions arrive before this event. Tied decisions arrive after a quote update,
    // or immediately before an eligible print when the tape contains no tied quote.
    deliver(event.stamp - 1)
    if (event.kind === quoteKind) {
      if (event.ask > 21_000_000) throw new Error('This price exceeds the supported hypothetical quote range.')
      if (validQuote(event)) {
        quote = event
        lastMid = (event.price + event.ask) / 2
        pending.push(bestTargets(event, policy))
        deliver(event.stamp)
      } else {
        resetBook()
      }
    } else {
      deliver(event.stamp)
      if (event.kind === regularTradeKind && event.price > 0 && event.size > 0 && quote) {
        if (bid.units && event.price < bid.cents / 100) {
          bid = fill(bid, Math.min(event.size, bid.units), index)
        } else if (ask.units && event.price > ask.cents / 100) {
          ask = fill(ask, -Math.min(event.size, ask.units), index)
        }
      }
    }
    equity[index] = lastMid === null ? Number.NaN : cash + lastMid * position
    inventory[index] = position
    bids[index] = bid.cents
    asks[index] = ask.cents
    if (index % 65_536 === 0) onProgress?.(index / count)
  }
  onProgress?.(1)
  return { equity, inventory, bids, asks, fills: {
    indices: Int32Array.from(fillIndices), sizes: Int32Array.from(fillSizes), prices: Int32Array.from(fillPrices),
  } }
}

export function nextFill(trace: RunTrace, index: number) {
  const indices = trace.fills.indices
  let low = 0
  let high = indices.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (indices[middle] <= index) low = middle + 1
    else high = middle
  }
  return low
}

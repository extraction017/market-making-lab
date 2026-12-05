export type Scenario = 'ADVERSE' | 'QUEUE' | 'INVENTORY' | 'LATENCY'
export type Side = 'BUY' | 'SELL'
export type Mode = 'pnl' | 'reference' | 'inventory'
export type RunKey = 'baseline' | 'variant'

export interface Config {
  halfSpread: number
  latencyMs: number
  skew: number
  feeBps: number
}

export interface Level {
  price: number
  size: number
  ownSize: number
}

export interface Point {
  tick: number
  reference: number
  pnl: number
  inventory: number
  quoteBid: number | null
  quoteAsk: number | null
  bidAhead: number
  askAhead: number
  aggressor: Side
  flowSize: number
  informed: boolean
  bids: Level[]
  asks: Level[]
}

export interface Fill {
  tick: number
  side: Side
  price: number
  size: number
  reference: number
  futureReference: number | null
  markout: number | null
  informed: boolean
  orderId: number
  queueAheadBefore: number
}

export interface Metrics {
  fills: number
  volume: number
  pnl: number
  markout: number | null
  markedVolume: number
  peakInventory: number
  finalInventory: number
  fees: number
  executionEdge: number
  inventoryRevaluation: number
}

export interface Run {
  config: Config
  points: Point[]
  fills: Fill[]
  metrics: Metrics
}

export interface Comparison {
  scenario: Scenario
  seed: number
  tickMs: number
  markoutMs: number
  baseline: Run
  variant: Run
}

export interface Batch {
  seeds: { seed: number; baselinePnl: number; variantPnl: number; delta: number }[]
  meanDelta: number
  medianDelta: number
  variantWins: number
}

export interface Setup {
  scenario: Scenario
  seed: number
  a: Config
  b: Config
}

export interface SavedRun {
  id: string
  savedAt: string
  setup: Setup
}

function config(halfSpread: number, latencyMs = 0, skew = 0): Config {
  return { halfSpread, latencyMs, skew, feeBps: 0 }
}

export const lessons = {
  ADVERSE: {
    title: 'Adverse selection',
    question: 'Do more fills make a better market maker?',
    description: 'Both strategies face the same market. Tight quotes trade more readily. See what happens when some orders arrive just before the reference price moves.',
    prompt: 'Which run will have the higher 2 s markout?',
    measurement: 'Compare the signed move from the fill price to the reference two seconds later. Below zero means the price moved against the maker enough to erase its initial edge.',
    a: config(2),
    b: config(5),
  },
  QUEUE: {
    title: 'Queue position',
    question: 'What’s a one-tick price improvement worth?',
    description: 'Background orders rest two ticks from the reference. One strategy joins that queue and the other quotes a tick ahead of it.',
    prompt: 'Which run will execute more units?',
    measurement: 'Watch the depth ladder and the quantity ahead of your order. Earlier orders at the same price get filled first. A better price trades before either of them.',
    a: config(2),
    b: config(1),
  },
  INVENTORY: {
    title: 'Inventory risk',
    question: 'Can skew reduce exposure in a falling market?',
    description: 'Persistent selling pushes the reference lower. Compare symmetric quotes with a strategy that moves its quotes as its position grows.',
    prompt: 'Which run will have lower peak inventory?',
    measurement: 'When inventory is positive, the skewed strategy lowers its ask and moves its bid away. Compare the inventory paths and the cost of carrying exposure.',
    a: config(2),
    b: config(2, 0, 3),
  },
  LATENCY: {
    title: 'Quote latency',
    question: 'What happens while a quote update is in flight?',
    description: 'Both runs use the same quote rule. One arrives immediately, while the other reaches the book 750 ms after the decision.',
    prompt: 'Which run will have the higher 2 s markout?',
    measurement: 'Watch the quotes when the reference jumps. A pending update cannot protect a quote that is still live on the book.',
    a: config(2),
    b: config(2, 750),
  },
} satisfies Record<Scenario, {
  title: string
  question: string
  description: string
  prompt: string
  measurement: string
  a: Config
  b: Config
}>

export const scenarioIds = Object.keys(lessons) as Scenario[]

export function preset(scenario: Scenario, seed = 42): Setup {
  const { a, b } = lessons[scenario]
  return { scenario, seed, a: { ...a }, b: { ...b } }
}

export function endpoint(kind: 'compare' | 'batch', setup: Setup): string {
  const params = new URLSearchParams({ scenario: setup.scenario, seed: String(setup.seed) })
  for (const prefix of ['a', 'b'] as const) {
    const config = setup[prefix]
    params.set(prefix + 'Spread', String(config.halfSpread))
    params.set(prefix + 'Latency', String(config.latencyMs))
    params.set(prefix + 'Skew', String(config.skew))
    params.set(prefix + 'Fee', String(config.feeBps))
  }
  return '/api/' + kind + '?' + params
}

export function winner(comparison: Comparison): RunKey | 'draw' | 'unavailable' {
  const a = comparison.baseline.metrics
  const b = comparison.variant.metrics
  let difference: number
  switch (comparison.scenario) {
    case 'QUEUE':
      difference = b.volume - a.volume
      break
    case 'INVENTORY':
      difference = a.peakInventory - b.peakInventory
      break
    default:
      if (a.markout === null || b.markout === null) return 'unavailable'
      difference = b.markout - a.markout
  }
  if (Math.abs(difference) < 0.000001) return 'draw'
  return difference > 0 ? 'variant' : 'baseline'
}

export function format(value: number | null, digits = 1, plus = false): string {
  if (value === null) return '—'
  return (plus && value > 0 ? '+' : '') + value.toLocaleString('en-US', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

export function price(ticks: number | null): string {
  return ticks === null ? '—' : (ticks / 100).toFixed(2)
}

export function time(tick: number, tickMs: number): string {
  return ((tick * tickMs) / 1000).toFixed(2) + ' s'
}

const STORAGE_KEY = 'market-making-lab.setups.v1'

export function readLibrary(): SavedRun[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter((entry): entry is SavedRun =>
      typeof entry?.id === 'string' && typeof entry?.savedAt === 'string' &&
      scenarioIds.includes(entry.setup?.scenario) && Number.isInteger(entry.setup?.seed) &&
      entry.setup?.a && entry.setup?.b
    ).slice(0, 12)
  } catch {
    return []
  }
}

export function storeLibrary(library: SavedRun[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(library))
    return true
  } catch {
    return false
  }
}

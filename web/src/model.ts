import { encodeMarket, type MarketProgram } from './market/program'

export type Scenario = 'ADVERSE' | 'QUEUE' | 'INVENTORY' | 'LATENCY' | 'REGIME'
export type Side = 'BUY' | 'SELL'
export type Mode = 'pnl' | 'reference' | 'inventory'
export type RunKey = 'baseline' | 'variant'

export interface Config {
  halfSpread: number
  latencyMs: number
  skew: number
  feeBps: number
  policy: QuotePolicy
}

export interface QuotePolicy {
  orderSize: number
  positionLimit: number
  repriceTicks: number
  maxQuoteAgeMs: number
  adaptiveMode: number
  inventoryRisk?: number
}

export const defaultPolicy: QuotePolicy = { orderSize: 4, positionLimit: 0, repriceTicks: 1, maxQuoteAgeMs: 0, adaptiveMode: 0 }
export const signalNames = ['Fixed quote', 'Volatility widening', 'Flow tilt', 'Widening and tilt']

export function positionCap(policy: QuotePolicy) {
  return policy.positionLimit || ((policy.inventoryRisk ?? 0) > 0 ? 20 : 0)
}

export const halfSpreadSetting = { key: 'halfSpread', label: 'Half-spread', unit: 'ticks', min: 1, max: 12, step: 1 } as const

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
  regime: number
  backgroundRefreshed: boolean
  bids: Level[]
  asks: Level[]
  sweep: {
    bidBefore: number | null
    askBefore: number | null
    limit: number
    queueAheadBefore: number
    executedAtBetterPrices: number
    makerFilled: number
    quoteRejected: boolean
  }
  trace: Trace
}

export type QuoteAction = 'POSTED' | 'KEPT' | 'REPRICED' | 'REFRESHED' | 'RESIZED' | 'RISK_LIMITED' | 'REJECTED'

export interface Decision {
  tick: number
  dueTick: number
  inventory: number
  bid: number | null
  ask: number | null
  size: number
  signal: SignalReading
  control?: {
    remainingMs: number
    positionLimit: number
    bidDistance: number | null
    askDistance: number | null
  }
}

export interface SignalReading {
  events: number
  totalUnits: number
  signedUnits: number
  meanAbsoluteMove: number
  centerShift: number
  extraSpread: number
}

export interface QuoteState {
  id: number
  price: number
  remaining: number
  postedTick: number
}

export interface QuoteUpdate {
  action: QuoteAction
  capacity: number
  previous: QuoteState | null
  live: QuoteState | null
}

export interface TraceTrade {
  restingId: number
  makerSide: Side
  price: number
  size: number
  strategy: boolean
}

export interface Trace {
  decision: Decision
  arrival: { decision: Decision; bid: QuoteUpdate; ask: QuoteUpdate } | null
  bidAfter: QuoteState | null
  askAfter: QuoteState | null
  trades: TraceTrade[]
  unmatched: number
  accounting: { cashFixed: number; execution: number; revaluation: number; fees: number }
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
  maxDrawdown: number
}

export interface Run {
  config: Config
  points: Point[]
  fills: Fill[]
  metrics: Metrics
  diagnostics: DiagnosticsReport
  terminal: TerminalBook
  closeout: { pnl: number; executionEdge: number; fees: number; closedUnits: number; residualUnits: number; takerBps: number }
}

export interface TerminalBook {
  reference: number
  inventory: number
  bids: { price: number; size: number }[]
  asks: { price: number; size: number }[]
}

export type Cohort = 'ALL' | 'INFORMED' | 'ORDINARY' | 'MAKER_BUY' | 'MAKER_SELL'

export interface Horizon {
  ms: number
  fills: number
  volume: number
  missingVolume: number
  mean: number | null
  median: number | null
  p10: number | null
  negativeShare: number | null
}

export interface FlowProfile {
  kind: 'INFORMED' | 'ORDINARY'
  events: number
  submitted: number
  traded: number
  makerVolume: number
  withinLimit: number
  makerEvents: number
  blockedByPriority: number
  missingQuote: number
}

export interface RiskProfile {
  maxLong: number
  maxShort: number
  meanAbsoluteInventory: number
  drawdownTicks: number
  drawdownPeakTick: number
  drawdownTroughTick: number
  maxDrawdown: number
}

export interface DiagnosticsReport {
  markouts: { cohort: Cohort; volume: number; horizons: Horizon[] }[]
  flows: FlowProfile[]
  risk: RiskProfile
}

export interface Comparison {
  scenario: Scenario
  seed: number
  tickMs: number
  markoutMs: number
  market: MarketProgram | null
  baseline: Run
  variant: Run
  manifest: ReplayManifest
  audit: PairAudit
}

export type MatchOutcome = 'NO_FLOW' | 'WAITING_FOR_QUOTE' | 'RISK_LIMIT' | 'POST_ONLY_REJECTION'
  | 'LIMIT_MISSED' | 'BETTER_PRICE' | 'QUEUE_AHEAD' | 'FILLED'

export interface SideResult {
  matching: MatchOutcome
  quote: number | null
  filled: number
  queueAhead: number
  betterPriceUnits: number
}

export interface PairEvent {
  tick: number
  incoming: Side
  size: number
  limit: number
  baseline: SideResult
  variant: SideResult
  pnlGap: number
  changeInGap: number
  execution: number
  revaluation: number
  fees: number
  inventoryGap: number
}

export interface PairAudit {
  events: PairEvent[]
  fillVolumeDivergences: number
  quoteDivergences: number
  peakGapTick: number
  biggestStepTick: number
  cumulativeGap: number
}

export interface ReplayManifest {
  version: number
  tapeSha256: string
  baselineSha256: string
  variantSha256: string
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
  market?: MarketProgram
}

function config(halfSpread: number, latencyMs = 0, skew = 0): Config {
  return { halfSpread, latencyMs, skew, feeBps: 0, policy: defaultPolicy }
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
  REGIME: {
    title: 'Market regimes',
    question: 'Does the quote rule hold up when the tape changes?',
    description: 'The synthetic tape passes through consecutive market regimes. Use Market Studio to change the price process, flow and background liquidity in each phase.',
    prompt: 'Which run will have the higher session P&L?',
    measurement: 'Inspect the same seeds across market conditions and compare execution edge, risk and tail outcomes.',
    a: config(2),
    b: config(4, 250, 1),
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

export function setupParams(setup: Setup): URLSearchParams {
  const params = new URLSearchParams({ scenario: setup.scenario, seed: String(setup.seed) })
  if (setup.scenario === 'REGIME' && setup.market) params.set('market', encodeMarket(setup.market))
  for (const prefix of ['a', 'b'] as const) {
    const config = setup[prefix]
    params.set(prefix + 'Spread', String(config.halfSpread))
    params.set(prefix + 'Latency', String(config.latencyMs))
    params.set(prefix + 'Skew', String(config.skew))
    params.set(prefix + 'Fee', String(config.feeBps))
    params.set(prefix + 'Size', String(config.policy.orderSize))
    params.set(prefix + 'PositionLimit', String(config.policy.positionLimit))
    params.set(prefix + 'Reprice', String(config.policy.repriceTicks))
    params.set(prefix + 'MaxAge', String(config.policy.maxQuoteAgeMs))
    params.set(prefix + 'Adaptation', String(config.policy.adaptiveMode))
    if (config.policy.inventoryRisk) params.set(prefix + 'InventoryRisk', String(config.policy.inventoryRisk))
  }
  return params
}

export function endpoint(kind: 'compare' | 'batch', setup: Setup): string {
  return '/api/' + kind + '?' + setupParams(setup)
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
    case 'REGIME':
      difference = b.pnl - a.pnl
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

import { setupParams, type Config, type Setup, type Side } from '../model'
import { type Distribution, type Observation, type Summary } from '../research/model'
import { encodeMarket, type MarketProgram } from './program'

export interface MarketFrame {
  tick: number
  reference: number
  aggressor: Side
  reach: number
  size: number
  informed: boolean
  liquidity: { depth: number; inside: number; middle: number; outside: number; refresh: boolean }
  regime: number
}

export interface MarketSegment {
  index: number
  start: number
  end: number
  openingReference: number
  closingReference: number
  low: number
  high: number
  incomingUnits: number
  buyUnits: number
  informedUnits: number
  refreshes: number
  meanAbsoluteMove: number
}

export interface Preview {
  seed: number
  tickMs: number
  program: MarketProgram
  frames: MarketFrame[]
  segments: MarketSegment[]
}

export const shocks = {
  CONTROL: { label: 'Control', description: 'The current market program.' },
  THIN: { label: 'Thinner liquidity', description: 'Halves background depth at each level, with a minimum of one unit.' },
  SLOW_REPLENISHMENT: { label: 'Slow replenishment', description: 'Doubles the time between background refreshes, capped at 24 events.' },
  WIDE_BOOK: { label: 'Wider background', description: 'Moves each background level three ticks farther from the reference, subject to the model bounds.' },
  HIGH_VOLATILITY: { label: 'Higher volatility', description: 'Doubles the noise amplitude and adds one tick, capped at 12 ticks.' },
  FORCED_BUY: { label: 'Persistent buys', description: 'Sets the buy chance to 90% and turns off drift-aligned flow.' },
  FORCED_SELL: { label: 'Persistent sells', description: 'Sets the buy chance to 10% and turns off drift-aligned flow.' },
  HEAVY_ORDERS: { label: 'Larger orders', description: 'Doubles the incoming order cap, up to 40 units.' },
  DEEP_SWEEPS: { label: 'Deeper sweeps', description: 'Adds four ticks to the maximum distance the incoming order can reach.' },
  REVERSED_TREND: { label: 'Reversed trend', description: 'Flips the scheduled drift. Drift-aligned flow follows the new direction.' },
}

export type Shock = keyof typeof shocks
export type StressMetric = 'pnl' | 'drawdown' | 'volume' | 'peakInventory'
type Absolute = Record<StressMetric, Distribution>

export interface StressCase {
  shock: Shock
  market: MarketProgram
  baseline: Absolute
  variant: Absolute
  paired: Summary
  meanPnlInterval: { low: number; high: number }
  baselines: Observation[]
  variants: Observation[]
}

export interface StressResult {
  design: { market: MarketProgram; firstSeed: number; count: number; baseline: Config; variant: Config }
  cases: StressCase[]
}

export function marketUrl(seed: number, program?: MarketProgram) {
  const params = new URLSearchParams({ seed: String(seed) })
  if (program) params.set('market', encodeMarket(program))
  return '/api/market?' + params
}

export function stressUrl(setup: Setup, count: number) {
  const params = setupParams(setup)
  params.set('count', String(count))
  return '/api/stress?' + params
}

export function stressSetup(result: StressResult, item: StressCase, seed: number): Setup {
  return { scenario: 'REGIME', market: item.market, a: result.design.baseline, b: result.design.variant, seed }
}

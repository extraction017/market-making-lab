import { setupParams, type Config, type Scenario, type Setup } from '../model'
import { type MarketProgram } from '../market/program'
import { type Distribution, type Observation, type Parameter } from './model'

export type AttributionMetric = 'PNL' | 'DRAWDOWN' | 'VOLUME' | 'PEAK_INVENTORY' | 'CLOSEOUT_PNL'

export const attributionMetrics = {
  PNL: { key: 'pnl', label: 'P&L', unit: 'tick × unit' },
  DRAWDOWN: { key: 'drawdown', label: 'Drawdown', unit: 'tick × unit' },
  VOLUME: { key: 'volume', label: 'Filled volume', unit: 'units' },
  PEAK_INVENTORY: { key: 'peakInventory', label: 'Peak inventory', unit: 'units' },
  CLOSEOUT_PNL: { key: 'closeoutPnl', label: 'Closeout P&L', unit: 'tick × unit' },
} as const

interface Change {
  parameter: Parameter
  baseline: number
  variant: number
}

interface Contribution {
  metric: AttributionMetric
  shapley: Distribution
  interval: { low: number; high: number }
  first: number
  last: number
  values: number[]
}

export interface Factor {
  change: Change
  contributions: Contribution[]
}

export interface Coalition {
  mask: number
  config: Config
  observations: Observation[]
}

export interface AttributionReport {
  design: {
    scenario: Scenario
    market: MarketProgram | null
    firstSeed: number
    count: number
    baseline: Config
    variant: Config
  }
  factors: Factor[]
  coalitions: Coalition[]
  totals: { metric: AttributionMetric; difference: Distribution; reconstructionError: number }[]
  interactions: { first: Parameter; second: Parameter; metric: AttributionMetric; mean: number }[]
}

export function configValues(config: Config): Record<Parameter, number> {
  return {
    SPREAD: config.halfSpread, LATENCY: config.latencyMs, SKEW: config.skew, FEE: config.feeBps,
    SIZE: config.policy.orderSize, POSITION_LIMIT: config.policy.positionLimit,
    REPRICE: config.policy.repriceTicks, MAX_AGE: config.policy.maxQuoteAgeMs,
    ADAPTATION: config.policy.adaptiveMode,
    INVENTORY_RISK: config.policy.inventoryRisk ?? 0,
  }
}

export function attributionSetup(report: AttributionReport, coalition: Coalition, seed: number): Setup {
  return { scenario: report.design.scenario, seed, a: report.design.baseline,
    b: coalition.config, market: report.design.market ?? undefined }
}

export function attributionUrl(setup: Setup, count: number) {
  const params = setupParams(setup)
  params.set('count', String(count))
  return '/api/attribution?' + params
}

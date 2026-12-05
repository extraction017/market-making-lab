import { setupParams, type Config, type Scenario, type Setup } from '../model'
import { type MarketProgram } from '../market/program'

export type Parameter = 'SPREAD' | 'LATENCY' | 'SKEW' | 'FEE' | 'SIZE' | 'POSITION_LIMIT' | 'REPRICE' | 'MAX_AGE' | 'ADAPTATION'
export type Objective = 'MEAN_PNL' | 'LOWER_TAIL' | 'DRAWDOWN'
export type Metric = 'pnl' | 'drawdown' | 'volume' | 'peakInventory' | 'markout'

export interface Axis {
  parameter: Parameter
  start: number
  end: number
  step: number
}

export interface Plan {
  x: Axis
  y: Axis
  searchCount: number
  holdoutCount: number
  objective: Objective
}

export interface Distribution {
  count: number
  mean: number
  standardDeviation: number
  min: number
  p10: number
  median: number
  p90: number
  max: number
  lowerTailMean: number
}

export interface Observation {
  seed: number
  pnl: number
  drawdown: number
  volume: number
  peakInventory: number
  markout: number | null
  execution: number
  revaluation: number
  fees: number
}

export interface Summary {
  pnl: Distribution
  drawdown: Distribution
  volume: Distribution
  peakInventory: Distribution
  markout: Distribution | null
  meanExecution: number
  meanRevaluation: number
  meanFees: number
  wins: number
  ties: number
  losses: number
}

export interface Cell {
  x: number
  y: number
  config: Config
  search: Summary
  variants: Observation[]
}

export interface ResearchResult {
  design: Plan & { scenario: Scenario; firstSeed: number; baseline: Config; template: Config; market: MarketProgram | null }
  xValues: number[]
  yValues: number[]
  searchBaselines: Observation[]
  cells: Cell[]
  selected: Cell
  frontier: FrontierPoint[]
  holdout: {
    firstSeed: number
    baselines: Observation[]
    variants: Observation[]
    summary: Summary
    meanPnlInterval: { low: number; high: number }
  }
}

export interface FrontierPoint {
  x: number
  y: number
  meanPnl: number
  lowerTailPnl: number
  meanDrawdown: number
  meanInventory: number
  efficient: boolean
  dominators: number
}

export const parameters: Record<Parameter, { label: string; unit: string; min: number; max: number; end: number; step: number }> = {
  SPREAD: { label: 'Half-spread', unit: 'ticks', min: 1, max: 12, end: 8, step: 1 },
  LATENCY: { label: 'Quote latency', unit: 'ms', min: 0, max: 2000, end: 1000, step: 250 },
  SKEW: { label: 'Inventory skew', unit: '', min: 0, max: 5, end: 5, step: 1 },
  FEE: { label: 'Maker fee', unit: 'bps', min: 0, max: 5, end: 5, step: 1 },
  SIZE: { label: 'Quote size', unit: 'units', min: 1, max: 25, end: 5, step: 1 },
  POSITION_LIMIT: { label: 'Position limit', unit: 'units', min: 0, max: 200, end: 40, step: 10 },
  REPRICE: { label: 'Reprice threshold', unit: 'ticks', min: 1, max: 10, end: 5, step: 1 },
  MAX_AGE: { label: 'Max quote age', unit: 'ms', min: 0, max: 5000, end: 2000, step: 500 },
  ADAPTATION: { label: 'Signal rule', unit: '', min: 0, max: 3, end: 3, step: 1 },
}

export const objectives: Record<Objective, string> = {
  MEAN_PNL: 'Highest mean P&L difference',
  LOWER_TAIL: 'Highest worst-decile P&L difference',
  DRAWDOWN: 'Lowest mean drawdown',
}

export const metrics: Record<Metric, { label: string; unit: string }> = {
  pnl: { label: 'P&L', unit: 'tick × unit' },
  drawdown: { label: 'Max drawdown', unit: 'tick × unit' },
  volume: { label: 'Filled volume', unit: 'units' },
  peakInventory: { label: 'Peak inventory', unit: 'units' },
  markout: { label: '2 s markout', unit: 'ticks / unit' },
}

export function defaultAxis(parameter: Parameter): Axis {
  const { min, end, step } = parameters[parameter]
  return { parameter, start: min, end, step }
}

export function defaultPlan(): Plan {
  return { x: defaultAxis('SPREAD'), y: defaultAxis('LATENCY'), searchCount: 24, holdoutCount: 24, objective: 'MEAN_PNL' }
}

export function axisCount(axis: Axis) {
  const { start, end, step } = axis
  const bounds = parameters[axis.parameter]
  if (![start, end, step].every(Number.isInteger) || start < bounds.min || end > bounds.max ||
      start > end || step < 1 || (end - start) % step !== 0) return 0
  return (end - start) / step + 1
}

export function researchUrl(setup: Setup, plan: Plan) {
  const params = setupParams(setup)
  params.set('objective', plan.objective)
  params.set('searchCount', String(plan.searchCount))
  params.set('holdoutCount', String(plan.holdoutCount))
  for (const key of ['x', 'y'] as const) {
    const axis = plan[key]
    params.set(key, axis.parameter)
    params.set(key + 'Start', String(axis.start))
    params.set(key + 'End', String(axis.end))
    params.set(key + 'Step', String(axis.step))
  }
  return '/api/research?' + params
}

export function resultSetup(result: ResearchResult, cell: Cell, seed: number): Setup {
  return { scenario: result.design.scenario, seed, a: result.design.baseline, b: cell.config, market: result.design.market ?? undefined }
}

export function measure(observation: Observation, metric: Metric): number | null {
  return observation[metric]
}

export function delta(baseline: Observation, variant: Observation, metric: Metric) {
  const before = measure(baseline, metric)
  const after = measure(variant, metric)
  return before === null || after === null ? null : after - before
}

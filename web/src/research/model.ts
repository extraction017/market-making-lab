import { preset, setupParams, type Config, type Scenario, type Setup } from '../model'
import { type MarketProgram } from '../market/program'

export type Parameter = 'SPREAD' | 'LATENCY' | 'SKEW' | 'FEE' | 'SIZE' | 'POSITION_LIMIT' | 'REPRICE' | 'MAX_AGE' | 'ADAPTATION' | 'INVENTORY_RISK'
export type Objective = 'MEAN_PNL' | 'LOWER_TAIL' | 'DRAWDOWN' | 'MEAN_CLOSEOUT' | 'LOWER_TAIL_CLOSEOUT'
export type Metric = 'pnl' | 'closeoutPnl' | 'residualUnits' | 'drawdown' | 'volume' | 'peakInventory' | 'markout'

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
  minMeanVolume: number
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
  closeoutPnl: number
  residualUnits: number
}

export interface Summary {
  pnl: Distribution
  closeoutPnl: Distribution
  residualUnits: Distribution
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
  meanVolume: number
  eligible: boolean
}

export interface ResearchResult {
  design: Plan & { scenario: Scenario; firstSeed: number; baseline: Config; template: Config; market: MarketProgram | null }
  xValues: number[]
  yValues: number[]
  searchBaselines: Observation[]
  cells: Cell[]
  selected: Cell
  frontier: FrontierPoint[]
  closeoutFrontier: FrontierPoint[]
  holdout: {
    firstSeed: number
    baselines: Observation[]
    variants: Observation[]
    summary: Summary
    meanPnlInterval: { low: number; high: number }
    meanCloseoutInterval: { low: number; high: number }
    meanVolume: number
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
  INVENTORY_RISK: { label: 'Inventory control risk', unit: '', min: 0, max: 10, end: 10, step: 2 },
}

export const objectives: Record<Objective, string> = {
  MEAN_PNL: 'Highest mean P&L difference',
  LOWER_TAIL: 'Highest worst-decile P&L difference',
  DRAWDOWN: 'Lowest mean drawdown',
  MEAN_CLOSEOUT: 'Highest mean closeout P&L difference',
  LOWER_TAIL_CLOSEOUT: 'Highest worst-decile closeout P&L difference',
}

export const metrics: Record<Metric, { label: string; unit: string }> = {
  pnl: { label: 'P&L', unit: 'tick × unit' },
  closeoutPnl: { label: 'Closeout P&L', unit: 'tick × unit' },
  residualUnits: { label: 'Residual after closeout', unit: 'units' },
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
  return { x: defaultAxis('SPREAD'), y: defaultAxis('LATENCY'), searchCount: 24, holdoutCount: 24, objective: 'MEAN_PNL', minMeanVolume: 0 }
}

export function inventoryStudy(): { setup: Setup; plan: Plan } {
  const setup = preset('INVENTORY')
  return {
    setup: {
      ...setup, a: { ...setup.a, policy: { ...setup.a.policy, positionLimit: 20 } },
      b: { ...setup.b, skew: 0, policy: { ...setup.b.policy, positionLimit: 20 } },
    },
    plan: {
      ...defaultPlan(), x: defaultAxis('INVENTORY_RISK'), y: { ...defaultAxis('SPREAD'), end: 4 },
      objective: 'MEAN_CLOSEOUT', minMeanVolume: 70,
    },
  }
}
export function isCloseoutObjective(objective: Objective) {
  return objective === 'MEAN_CLOSEOUT' || objective === 'LOWER_TAIL_CLOSEOUT'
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
  params.set('minMeanVolume', String(plan.minMeanVolume))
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

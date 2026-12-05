import { setupParams, type Config, type Scenario, type Setup } from '../model'
import { type MarketProgram } from '../market/program'
import { type Distribution } from './model'

export type Trigger = 'INFORMED_ORDER' | 'ORDINARY_ORDER' | 'LARGE_ORDER' | 'REFERENCE_JUMP' | 'BOOK_REFRESH' | 'PHASE_START'

export const triggers: Record<Trigger, string> = {
  INFORMED_ORDER: 'Informed incoming order',
  ORDINARY_ORDER: 'Ordinary incoming order',
  LARGE_ORDER: 'Large incoming order',
  REFERENCE_JUMP: 'Reference jump',
  BOOK_REFRESH: 'Background refresh',
  PHASE_START: 'Market phase start',
}

export interface EventDesign {
  count: number
  trigger: Trigger
  threshold: number
  lookback: number
  horizon: number
  signed: boolean
}

export interface Example {
  seed: number
  tick: number
  direction: number
  size: number
  reference: number
  baselineFill: number
  variantFill: number
  baselinePnl: number
  variantPnl: number
  referenceMove: number
}

export interface EventReport {
  design: EventDesign & { scenario: Scenario; market: MarketProgram | null; firstSeed: number; baseline: Config; variant: Config }
  tickMs: number
  matched: number
  used: number
  clipped: number
  overlapped: number
  examples: Example[]
  paths: { seed: number; events: number; baselineFillShare: number; variantFillShare: number }[]
  estimates: {
    offset: number
    meanReferenceMove: number | null
    meanBaselinePnl: number | null
    meanVariantPnl: number | null
    pnlDelta: Distribution | null
    interval: { low: number; high: number } | null
    meanBaselineInventory: number | null
    meanVariantInventory: number | null
  }[]
}

export function eventUrl(setup: Setup, design: EventDesign) {
  const params = setupParams(setup)
  for (const [key, value] of Object.entries(design)) params.set(key, String(value))
  return '/api/event-study?' + params
}

export function exampleSetup(report: EventReport, example: Example): Setup {
  return { scenario: report.design.scenario, seed: example.seed, a: report.design.baseline,
    b: report.design.variant, market: report.design.market ?? undefined }
}

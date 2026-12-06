export type PhaseKind = 'CALM' | 'BUY_PRESSURE' | 'SELL_PRESSURE' | 'THIN_BOOK' | 'RECOVERY'

export interface Phase {
  kind: PhaseKind
  steps: number
  drift: number
  volatility: number
  buyShare: number
  maxOrder: number
  maxReach: number
  depth: number
  inside: number
  refreshSteps: number
  informedShare: number
}

export interface MarketProgram {
  phases: Phase[]
}

export type PhaseField = Exclude<keyof Phase, 'kind'>

interface FieldDefinition {
  label: string
  min: number
  max: number
  unit?: string
}

export const phaseFields: Record<PhaseField, FieldDefinition> = {
  steps: { label: 'Duration', min: 8, max: 200, unit: 'events' },
  drift: { label: 'Scheduled move', min: -12, max: 12, unit: 'ticks / 4 events' },
  volatility: { label: 'Noise amplitude', min: 0, max: 12, unit: 'ticks' },
  buyShare: { label: 'Ordinary buy chance', min: 0, max: 100, unit: '%' },
  maxOrder: { label: 'Incoming order cap', min: 1, max: 40, unit: 'units' },
  maxReach: { label: 'Max limit distance', min: 1, max: 30, unit: 'ticks' },
  depth: { label: 'Background size per level', min: 1, max: 40, unit: 'units' },
  inside: { label: 'Nearest background level', min: 1, max: 15, unit: 'ticks' },
  refreshSteps: { label: 'Background refresh', min: 1, max: 24, unit: 'events' },
  informedShare: { label: 'Informed flow chance', min: 0, max: 100, unit: '%' },
}

export const phaseLabels: Record<PhaseKind, string> = {
  CALM: 'Calm market',
  BUY_PRESSURE: 'Buy pressure',
  SELL_PRESSURE: 'Sell pressure',
  THIN_BOOK: 'Thin book',
  RECOVERY: 'Recovery',
}

export const phaseColors: Record<PhaseKind, string> = {
  CALM: '#586e82',
  BUY_PRESSURE: '#156352',
  SELL_PRESSURE: '#8d3543',
  THIN_BOOK: '#80501f',
  RECOVERY: '#234f75',
}

export const fieldOrder = Object.keys(phaseFields) as PhaseField[]
export const maxPhases = 6
export const maxSteps = 480

const phaseDefaults: Record<PhaseKind, Omit<Phase, 'kind'>> = {
  CALM: { steps: 48, drift: 0, volatility: 1, buyShare: 50, maxOrder: 7, maxReach: 5, depth: 6, inside: 3, refreshSteps: 5, informedShare: 0 },
  BUY_PRESSURE: { steps: 36, drift: 5, volatility: 1, buyShare: 73, maxOrder: 10, maxReach: 7, depth: 4, inside: 4, refreshSteps: 6, informedShare: 34 },
  SELL_PRESSURE: { steps: 36, drift: -5, volatility: 1, buyShare: 27, maxOrder: 10, maxReach: 7, depth: 4, inside: 4, refreshSteps: 6, informedShare: 34 },
  THIN_BOOK: { steps: 32, drift: -4, volatility: 3, buyShare: 31, maxOrder: 12, maxReach: 9, depth: 2, inside: 6, refreshSteps: 9, informedShare: 35 },
  RECOVERY: { steps: 44, drift: -1, volatility: 1, buyShare: 48, maxOrder: 7, maxReach: 5, depth: 7, inside: 3, refreshSteps: 5, informedShare: 5 },
}

export function newPhase(kind: PhaseKind): Phase {
  return { kind, ...phaseDefaults[kind] }
}

export function totalSteps(program: MarketProgram) {
  return program.phases.reduce((count, phase) => count + phase.steps, 0)
}

export function encodeMarket(program: MarketProgram) {
  return program.phases.map(phase => [phase.kind, ...fieldOrder.map(field => phase[field])].join(':')).join(';')
}

export function isPhaseKind(value: unknown): value is PhaseKind {
  return typeof value === 'string' && Object.hasOwn(phaseLabels, value)
}

function isPhase(value: unknown): value is Phase {
  if (typeof value !== 'object' || value === null || !('kind' in value) || !isPhaseKind(value.kind)) return false
  const record = value as Record<string, unknown>
  return fieldOrder.every(key => {
    const data = record[key]
    return typeof data === 'number' && Number.isInteger(data) && data >= phaseFields[key].min && data <= phaseFields[key].max
  })
}

export function isMarket(value: unknown): value is MarketProgram {
  if (typeof value !== 'object' || value === null || !('phases' in value) || !Array.isArray(value.phases)) return false
  return value.phases.length > 0 && value.phases.length <= maxPhases
    && value.phases.every(isPhase) && totalSteps({ phases: value.phases }) <= maxSteps
}

export function cleanMarket(value: MarketProgram): MarketProgram {
  return { phases: value.phases.map(phase => {
    const next = newPhase(phase.kind)
    for (const key of fieldOrder) next[key] = phase[key]
    return next
  }) }
}

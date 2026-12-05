import { format, price, time, type Comparison, type Setup } from '../model'
import { phaseLabels } from '../market/program'

interface Fact {
  label: string
  baseline: string
  variant: string
}

export interface InvestigationModel {
  anchor: number
  question: string
  evidence: string
  tradeoff: string
  facts: Fact[]
  action: string
  challenge: Setup
  metric: 'volume' | 'markout' | 'peakInventory' | 'pnl' | 'maxDrawdown'
}

function setup(data: Comparison): Setup {
  return { scenario: data.scenario, seed: data.seed, a: data.baseline.config, b: data.variant.config,
    market: data.market ?? undefined }
}

function regular(data: Comparison) {
  const firstDifference = data.audit.events.find(event => event.baseline.filled !== event.variant.filled)
  return firstDifference?.tick ?? data.audit.biggestStepTick
}

function paired(data: Comparison, tick: number) {
  const event = data.audit.events[tick]
  return [
    { label: 'Live quote on incoming side', baseline: price(event.baseline.quote), variant: price(event.variant.quote) },
    { label: 'Own units executed', baseline: String(event.baseline.filled), variant: String(event.variant.filled) },
  ]
}

function adverse(data: Comparison): InvestigationModel {
  const eligible = data.baseline.fills.filter(fill => fill.informed && fill.markout !== null)
  const fill = eligible.reduce<typeof eligible[number] | undefined>((best, item) =>
    !best || item.markout! < best.markout! ? item : best, undefined)
  const tick = fill?.tick ?? regular(data)
  const next = setup(data)
  const spread = next.a.halfSpread === next.b.halfSpread ? Math.min(12, next.b.halfSpread + 3) : next.a.halfSpread
  if (spread === next.b.halfSpread) next.b = { ...next.b, halfSpread: Math.max(1, spread - 3) }
  else next.b = { ...next.b, halfSpread: spread }
  const observed = fill ? 'At this informed order, the baseline’s two-second markout was ' + format(fill.markout, 1, true) + ' ticks per unit.'
    : 'This seed did not produce an eligible informed Baseline fill. The replay shows a paired execution event.'
  return { anchor: tick, question: 'Does getting a fill mean the quote was good?', evidence: observed,
    tradeoff: 'A closer quote trades with more incoming orders. A directional order can reach it before the synthetic reference moves.',
    facts: paired(data, tick), action: 'Use a ' + next.b.halfSpread + '-tick Variant half-spread', challenge: next, metric: 'markout' }
}

function queue(data: Comparison): InvestigationModel {
  const comparison = data.audit.events.find(event => event.baseline.matching === 'QUEUE_AHEAD' && event.variant.filled > 0)
  const tick = comparison?.tick ?? regular(data)
  const event = data.audit.events[tick]
  const next = setup(data)
  const spread = next.a.halfSpread === next.b.halfSpread ? Math.max(1, next.b.halfSpread - 1) : next.a.halfSpread
  next.b = { ...next.b, halfSpread: spread === next.b.halfSpread ? Math.min(12, spread + 1) : spread }
  return {
    anchor: tick, question: 'How much is a place in front of the queue worth?',
    evidence: comparison ? 'The incoming order could reach both quotes. The earlier Baseline orders used its available quantity.'
      : 'Use the live prices and same-price queue to compare priority at this event.',
    tradeoff: 'Price priority can move an order ahead of an entire waiting queue. Quoting closer also gives up some price edge.',
    facts: [...paired(data, tick), { label: 'Units ahead at own quote',
      baseline: event.baseline.quote === null ? '—' : String(event.baseline.queueAhead),
      variant: event.variant.quote === null ? '—' : String(event.variant.queueAhead) }],
    action: 'Use a ' + next.b.halfSpread + '-tick Variant half-spread', challenge: next, metric: 'volume',
  }
}

function inventory(data: Comparison): InvestigationModel {
  const tick = data.audit.events.reduce((best, event) =>
    Math.abs(event.inventoryGap) > Math.abs(best.inventoryGap) ? event : best).tick
  const a = data.baseline.points[tick]
  const b = data.variant.points[tick]
  const next = setup(data)
  next.b = { ...next.b, skew: next.b.skew === 0 ? 3 : 0 }
  return {
    anchor: tick, question: 'What happens after a market maker keeps buying?',
    evidence: 'At the widest inventory difference, the runs mark their positions at the same reference of ' + price(a.reference) + '.',
    tradeoff: 'With long inventory, skew moves the bid farther away and the ask closer. Lower exposure can change both execution volume and P&L.',
    facts: [
      { label: 'Inventory after this event', baseline: format(a.inventory, 0, true), variant: format(b.inventory, 0, true) },
      { label: 'Next target bid / ask calculated at this event',
        baseline: price(a.trace.decision.bid) + ' / ' + price(a.trace.decision.ask),
        variant: price(b.trace.decision.bid) + ' / ' + price(b.trace.decision.ask) },
      { label: 'Peak absolute inventory', baseline: format(data.baseline.metrics.peakInventory, 0), variant: format(data.variant.metrics.peakInventory, 0) },
    ],
    action: 'Set Variant skew to ' + next.b.skew, challenge: next, metric: 'peakInventory',
  }
}

function latency(data: Comparison): InvestigationModel {
  const fill = data.variant.fills.filter(item => item.markout !== null).reduce<(typeof data.variant.fills)[number] | undefined>((best, item) =>
    !best || item.markout! < best.markout! ? item : best, undefined)
  const tick = fill?.tick ?? regular(data)
  const a = data.baseline.points[tick]
  const b = data.variant.points[tick]
  const next = setup(data)
  next.b = { ...next.b, latencyMs: next.b.latencyMs === next.a.latencyMs ? (next.a.latencyMs ? 0 : 750) : next.a.latencyMs }
  const decisionAge = (point: typeof a) => point.trace.arrival ? time(point.tick - point.trace.arrival.decision.tick, data.tickMs) : 'Pending'
  return {
    anchor: tick, question: 'Can an old quote trade after the reference changes?',
    evidence: fill ? 'The Variant fill at this event had a two-second markout of ' + format(fill.markout, 1, true) + ' ticks per unit.'
      : 'Compare when the live quotes were decided and whether their updates arrived before matching.',
    tradeoff: 'Matching uses the quote already live at the exchange. A decision and its arrival can be several events apart.',
    facts: [...paired(data, tick), { label: 'Age of arriving decision', baseline: decisionAge(a), variant: decisionAge(b) }],
    action: 'Set Variant latency to ' + next.b.latencyMs + ' ms', challenge: next, metric: 'markout',
  }
}

function regimes(data: Comparison): InvestigationModel {
  const tick = data.audit.biggestStepTick
  const event = data.audit.events[tick]
  const phase = data.market?.phases[data.baseline.points[tick].regime]
  const next = setup(data)
  next.b = { ...next.b, policy: { ...next.b.policy, positionLimit: next.b.policy.positionLimit ? 0 : 12 } }
  return {
    anchor: tick, question: 'Which market regime puts this rule under pressure?',
    evidence: (phase ? phaseLabels[phase.kind] + ' contains' : 'This event is') + ' the largest one-event change in the paired P&L gap.',
    tradeoff: 'A position cap can cut exposure when the market changes. It also removes quoting capacity on the side that increases the position.',
    facts: [...paired(data, tick), { label: 'Inventory after this event',
      baseline: format(data.baseline.points[tick].inventory, 0, true), variant: format(data.variant.points[tick].inventory, 0, true) },
    { label: 'P&L gap change at this event', baseline: 'Reference run', variant: format(event.changeInGap, 2, true) }],
    action: 'Set Variant position limit to ' + (next.b.policy.positionLimit || 'unlimited'), challenge: next, metric: 'maxDrawdown',
  }
}

export function investigation(data: Comparison): InvestigationModel {
  switch (data.scenario) {
    case 'ADVERSE': return adverse(data)
    case 'QUEUE': return queue(data)
    case 'INVENTORY': return inventory(data)
    case 'LATENCY': return latency(data)
    case 'REGIME': return regimes(data)
  }
}

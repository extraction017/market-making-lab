import { SlidersHorizontal } from 'lucide-react'
import { RunLabel } from '../RunLabel'
import { signalNames, type QuotePolicy, type RunKey, type Setup } from '../model'

const fields = [
  { key: 'orderSize', label: 'Quote size', unit: 'units', min: 1, max: 25, step: 1 },
  { key: 'positionLimit', label: 'Position limit', unit: 'units', min: 0, max: 200, step: 1 },
  { key: 'repriceTicks', label: 'Reprice threshold', unit: 'ticks', min: 1, max: 10, step: 1 },
  { key: 'maxQuoteAgeMs', label: 'Max quote age', unit: 'ms', min: 0, max: 5000, step: 1 },
] as const

const sides: { key: 'a' | 'b'; label: RunKey }[] = [
  { key: 'a', label: 'baseline' },
  { key: 'b', label: 'variant' },
]

export function PolicyFields({ setup, onChange }: { setup: Setup; onChange: (setup: Setup) => void }) {
  function update(run: 'a' | 'b', key: keyof QuotePolicy, value: number) {
    const config = setup[run]
    onChange({ ...setup, [run]: { ...config, policy: { ...config.policy, [key]: value } } })
  }

  return <details className="policy-settings">
    <summary><SlidersHorizontal size={13} /> Quote policy</summary>
    <p>Zero quote age disables timed refresh. The reprice threshold lets a live quote keep its queue position through smaller price changes.</p>
    <div className="config-grid">
      <span /><RunLabel run="baseline" /><RunLabel run="variant" />
      {fields.map(({ key, label, unit, min, max, step }) => <div className="config-row" key={key}>
        <div className="config-title">{label}<small>{unit}</small></div>
        {sides.map(run => <input key={run.key} aria-label={(run.key === 'a' ? 'Baseline ' : 'Variant ') + label}
          type="number" min={min} max={max} step={step} required
          value={Number.isNaN(setup[run.key].policy[key]) ? '' : setup[run.key].policy[key]}
          onChange={event => update(run.key, key, event.target.valueAsNumber)} />)}
      </div>)}
      <div className="config-row">
        <div className="config-title">Inventory control<small>risk level</small></div>
        {sides.map(run => <select key={run.key} aria-label={(run.key === 'a' ? 'Baseline' : 'Variant') + ' inventory control'}
          value={setup[run.key].policy.inventoryRisk ?? 0} onChange={event => update(run.key, 'inventoryRisk', Number(event.target.value))}>
          <option value={0}>Off</option>
          {Array.from({ length: 10 }, (_, index) => index + 1).map(risk => <option key={risk} value={risk}>{risk}</option>)}
        </select>)}
      </div>
    </div>
    <p>Inventory control adjusts both quotes for inventory and time to session end. A zero position limit uses a 20-unit cap with inventory control and leaves inventory uncapped with it off.</p>
    <div className="signal-policy-fields">
      {sides.map(run => <label key={run.key}>
        <span><RunLabel run={run.label} /> signal rule</span>
        <select value={setup[run.key].policy.adaptiveMode} onChange={event => update(run.key, 'adaptiveMode', Number(event.target.value))}>
          {signalNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
        </select>
      </label>)}
    </div>
    <p>Adaptive rules use the previous eight tape events. Volatility can widen quotes, and net aggressive volume can move their center.</p>
  </details>
}

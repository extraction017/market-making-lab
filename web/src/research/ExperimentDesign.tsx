import { ArrowRight, FlaskConical } from 'lucide-react'
import { useId, type FormEvent } from 'react'
import { RunLabel } from '../Panels'
import { format, lessons, positionCap, signalNames, type Setup } from '../model'
import { axisCount, defaultAxis, objectives, parameters, type Axis, type Objective, type Parameter, type Plan } from './model'

function AxisEditor({ label, axis, onChange }: { label: string; axis: Axis; onChange: (axis: Axis) => void }) {
  const id = useId()
  const definition = parameters[axis.parameter]
  return <fieldset className="axis-editor">
    <legend>{label}</legend>
    <label htmlFor={id} className="sr-only">{label} parameter</label>
    <select id={id} value={axis.parameter} onChange={event => onChange(defaultAxis(event.target.value as Parameter))}>
      {Object.entries(parameters).map(([key, parameter]) => <option key={key} value={key}>
        {parameter.label}{parameter.unit ? ' (' + parameter.unit + ')' : ''}
      </option>)}
    </select>
    <div className="axis-fields">
      {(['start', 'end', 'step'] as const).map(field => <label key={field}>
        <span>{{ start: 'From', end: 'To', step: 'Step' }[field]}</span>
        <input aria-label={label + ' ' + field} type="number" value={Number.isNaN(axis[field]) ? '' : axis[field]}
          min={field === 'step' ? 1 : definition.min}
          max={field === 'step' ? definition.max - definition.min : definition.max}
          required onChange={event => onChange({ ...axis, [field]: event.target.valueAsNumber })} />
      </label>)}
    </div>
    {axis.parameter === 'ADAPTATION' && <p className="signal-axis-key">{signalNames.map((name, i) => i + ' ' + name).join(' · ')}</p>}
  </fieldset>
}

function SeedRange({ label, start, count }: { label: string; start: number; count: number }) {
  return <div className="seed-range">
    <dt>{label}</dt>
    <dd>{Number.isInteger(start) && Number.isInteger(count) ? format(start, 0) + '–' + format(start + count - 1, 0) : '—'}</dd>
  </div>
}

export function ExperimentDesign({ setup, plan, onChange, onRun, busy, onSetup, onCancel, onExample, onRestore }: {
  setup: Setup
  plan: Plan
  onChange: (plan: Plan) => void
  onRun: () => void
  onCancel: () => void
  busy: boolean
  onSetup: () => void
  onExample: () => void
  onRestore?: () => void
}) {
  const columns = axisCount(plan.x)
  const rows = axisCount(plan.y)
  const cells = columns * rows
  const axisError = plan.x.parameter === plan.y.parameter ? 'Choose two different parameters.'
    : columns === 0 || rows === 0 ? 'Choose a step that lands exactly on each end value.'
    : columns > 12 || rows > 12 || cells > 96 ? 'Use up to 12 values per axis and 96 configurations in total.' : ''
  const seedError = setup.seed + plan.searchCount + plan.holdoutCount - 1 > 999_999_999
    ? 'The seed range exceeds 999,999,999. Use an earlier first seed in the Workbench.' : ''
  const id = useId()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!axisError && !seedError && !busy) onRun()
  }

  return <form className="panel research-design" onSubmit={submit} aria-labelledby="design-heading">
    <div className="panel-heading">
      <h2 id="design-heading">Experiment design</h2>
      <button type="button" className="secondary small" onClick={onSetup}>Edit in Workbench</button>
    </div>
    <div className="research-design-body">
      <div className="research-source">
        <div>
          <strong>{lessons[setup.scenario].title}</strong>
          <p>Source experiment · First seed {format(setup.seed, 0)}</p>
        </div>
        <dl>
          <div><dt><RunLabel run="baseline" /></dt><dd>{setup.a.halfSpread} ticks · {setup.a.latencyMs} ms · {setup.a.skew} skew · {setup.a.feeBps} bps</dd></div>
          <div><dt><RunLabel run="variant" /> template</dt><dd>{setup.b.halfSpread} ticks · {setup.b.latencyMs} ms · {setup.b.skew} skew · {setup.b.feeBps} bps</dd></div>
        </dl>
        <details className="source-policy">
          <summary>Quote policy in both runs</summary>
          <dl>{(['a', 'b'] as const).map(key => {
            const policy = setup[key].policy
            return <div key={key}>
              <dt>{key === 'a' ? 'Baseline' : 'Variant'}</dt>
              <dd>{policy.orderSize} units · {positionCap(policy) || 'no'} cap · {policy.repriceTicks} tick refresh
                {' '}· {policy.maxQuoteAgeMs ? policy.maxQuoteAgeMs + ' ms age limit' : 'no age limit'}
                {policy.inventoryRisk ? ' · Inventory control ' + policy.inventoryRisk : ''}
                {' '}· {signalNames[policy.adaptiveMode]}</dd>
            </div>
          })}</dl>
        </details>
        <div className="research-source-actions">
          {onRestore ? <button className="secondary small" type="button" disabled={busy} onClick={onRestore}>Use Workbench setup</button>
            : <button className="secondary small" type="button" disabled={busy} onClick={onExample}><FlaskConical size={14} /> Load inventory example</button>}
        </div>
      </div>
      <fieldset disabled={busy} className="axis-grid">
        <legend className="sr-only">Parameter grid</legend>
        <AxisEditor label="Horizontal axis" axis={plan.x} onChange={x => onChange({ ...plan, x })} />
        <AxisEditor label="Vertical axis" axis={plan.y} onChange={y => onChange({ ...plan, y })} />
      </fieldset>
      <fieldset className="search-fields" disabled={busy}>
        <legend className="sr-only">Seed splits and objective</legend>
        {(['searchCount', 'holdoutCount'] as const).map(field => <label key={field}>
          <span>{field === 'searchCount' ? 'Search seeds' : 'Holdout seeds'}</span>
          <input type="number" min={8} max={80} required value={Number.isNaN(plan[field]) ? '' : plan[field]}
            onChange={event => onChange({ ...plan, [field]: event.target.valueAsNumber })} />
        </label>)}
        <label className="objective-field" htmlFor={id}>
          <span>Selection objective</span>
          <select id={id} value={plan.objective} onChange={event => onChange({ ...plan, objective: event.target.value as Objective })}>
            {Object.entries(objectives).map(([key, objective]) => <option key={key} value={key}>{objective}</option>)}
          </select>
        </label>
        <label className="objective-field">
          <span>Minimum mean filled volume on search seeds (units)</span>
          <input type="number" min={0} max={12000} required value={Number.isNaN(plan.minMeanVolume) ? '' : plan.minMeanVolume}
            onChange={event => onChange({ ...plan, minMeanVolume: event.target.valueAsNumber })} />
        </label>
      </fieldset>
      <dl className="research-seeds">
        <SeedRange label="Search" start={setup.seed} count={plan.searchCount} />
        <SeedRange label="Holdout" start={setup.seed + plan.searchCount} count={plan.holdoutCount} />
      </dl>
      {(axisError || seedError) && <p className="research-error" role="status">{axisError || seedError}</p>}
      <div className="research-run">
        <p>{cells ? cells + ' configurations. ' : ''}The holdout evaluates the search winner on separate seeds.</p>
        {busy ? <button className="secondary" type="button" onClick={onCancel}>Cancel request</button>
          : <button className="primary" type="submit" disabled={Boolean(axisError || seedError)}>Run sweep <ArrowRight size={16} /></button>}
      </div>
    </div>
  </form>
}

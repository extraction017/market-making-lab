import { ArrowDownRight, ArrowRight, BookOpen, FlaskConical, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { format, time, type Comparison, type Setup } from '../model'
import { RunLabel } from '../RunLabel'
import { investigation, type InvestigationModel } from './investigations'

const steps = ['Observe', 'Explain', 'Change one rule'] as const
type Step = typeof steps[number]
type Metric = InvestigationModel['metric']
const measures: Record<Metric, { label: string; unit: string; digits: number }> = {
  volume: { label: 'Variant filled volume', unit: 'units', digits: 0 },
  markout: { label: 'Variant 2 s markout', unit: 'ticks / unit', digits: 2 },
  peakInventory: { label: 'Variant peak inventory', unit: 'units', digits: 0 },
  pnl: { label: 'Variant session P&L', unit: 'tick × unit', digits: 2 },
  maxDrawdown: { label: 'Variant max drawdown', unit: 'tick × unit', digits: 2 },
}

interface Trial {
  origin: Setup
  setup: Setup
  anchor: number
  metric: Metric
  value: number | null
}

export function Investigation({ data, busy, onInspect, onTry }: {
  data: Comparison
  busy: boolean
  onInspect: (tick: number) => void
  onTry: (setup: Setup, tick: number) => void
}) {
  const [step, setStep] = useState<Step>('Observe')
  const [trial, setTrial] = useState<Trial | null>(null)
  const plan = investigation(data)
  const trialComplete = trial !== null && JSON.stringify(trial.setup.b) === JSON.stringify(data.variant.config)
    && JSON.stringify(trial.setup.a) === JSON.stringify(data.baseline.config)
    && JSON.stringify(trial.setup.market ?? null) === JSON.stringify(data.market ?? null)
  const metric = trialComplete ? measures[trial.metric] : measures[plan.metric]
  const after = trialComplete ? data.variant.metrics[trial.metric] : null
  const delta = trialComplete && after !== null && trial.value !== null ? after - trial.value : null

  function runTrial() {
    setTrial({
      origin: { scenario: data.scenario, seed: data.seed, a: data.baseline.config,
        b: data.variant.config, market: data.market ?? undefined },
      setup: plan.challenge,
      anchor: plan.anchor,
      metric: plan.metric,
      value: data.variant.metrics[plan.metric],
    })
    onTry(plan.challenge, plan.anchor)
  }

  return <section className="panel investigation" aria-labelledby="investigation-title">
    <div className="panel-heading">
      <h2 id="investigation-title"><BookOpen size={17} /> Guided investigation</h2>
      <div className="segmented" role="group" aria-label="Investigation step">
        {steps.map(item => <button key={item} type="button" aria-pressed={step === item} onClick={() => setStep(item)}>{item}</button>)}
      </div>
    </div>
    <div className="investigation-body">
      {step === 'Observe' && <>
        <div className="investigation-lead"><div>
          <h3>{plan.question}</h3>
          <p>{plan.evidence}</p>
        </div><button className="secondary small" onClick={() => onInspect(plan.anchor)}>Inspect {time(plan.anchor, data.tickMs)} <ArrowDownRight size={14} /></button></div>
        <dl className="investigation-facts">
          {plan.facts.map(fact => <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd><RunLabel run="baseline" /><strong>{fact.baseline}</strong></dd>
            <dd><RunLabel run="variant" /><strong>{fact.variant}</strong></dd>
          </div>)}
        </dl>
        <button className="secondary small investigation-next" onClick={() => setStep('Explain')}>See the mechanism <ArrowRight size={14} /></button>
      </>}
      {step === 'Explain' && <>
        <div className="investigation-lead"><div>
          <h3>{plan.question}</h3>
          <p>{plan.tradeoff}</p>
        </div><button className="secondary small" onClick={() => onInspect(plan.anchor)}>Return to evidence <ArrowDownRight size={14} /></button></div>
        <button className="secondary small investigation-next" onClick={() => setStep('Change one rule')}>Try a counterfactual <ArrowRight size={14} /></button>
      </>}
      {step === 'Change one rule' && <>
        {trialComplete ? <>
          <div className="investigation-lead"><div><h3>{metric.label}</h3>
            <p>Same market seed, one Variant setting changed. View the effect across the full session.</p></div>
            <button className="secondary small" disabled={busy} onClick={() => {
              onTry(trial.origin, trial.anchor)
              setTrial(null)
            }}><RotateCcw size={14} /> Restore original rule</button>
          </div>
          <dl className="investigation-trial">
            <div><dt>Before</dt><dd>{format(trial.value, metric.digits)} {metric.unit}</dd></div>
            <div><dt>After</dt><dd>{format(after, metric.digits)} {metric.unit}</dd></div>
            <div><dt>Change</dt><dd>{format(delta, metric.digits, true)} {metric.unit}</dd></div>
          </dl>
        </> : <div className="investigation-lead"><div>
          <h3>{plan.action}</h3>
          <p>Predict how {metric.label.toLowerCase()} changes. The new comparison returns to the same event and uses the same market seed.</p>
        </div><button className="primary" disabled={busy} onClick={runTrial}><FlaskConical size={15} /> Run counterfactual</button></div>}
      </>}
    </div>
  </section>
}

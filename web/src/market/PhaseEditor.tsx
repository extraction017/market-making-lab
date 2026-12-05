import { useId } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { fieldOrder, maxPhases, maxSteps, newPhase, phaseColors, phaseFields, phaseLabels, totalSteps,
  type MarketProgram, type Phase, type PhaseField, type PhaseKind } from './program'

function NumberField({ name, value, onChange }: { name: PhaseField; value: number; onChange: (value: number) => void }) {
  const definition = phaseFields[name]
  return <label className="market-control">
    <span>{definition.label}</span>
    <div><input type="number" min={definition.min} max={definition.max} required
      value={Number.isNaN(value) ? '' : value} onChange={event => onChange(event.target.valueAsNumber)} />
    <small>{definition.unit}</small></div>
  </label>
}

function PhaseSettings({ phase, onChange }: { phase: Phase; onChange: (phase: Phase) => void }) {
  const id = useId()
  return <div className="phase-settings">
    <label htmlFor={id} className="market-control phase-preset">
      <span>Phase preset</span>
      <select id={id} value={phase.kind} onChange={event => onChange(newPhase(event.target.value as PhaseKind))}>
        {Object.entries(phaseLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    {fieldOrder.map(field => <NumberField key={field} name={field} value={phase[field]}
      onChange={value => onChange({ ...phase, [field]: value })} />)}
  </div>
}

export function PhaseEditor({ program, selected, onSelect, onChange }: {
  program: MarketProgram
  selected: number
  onSelect: (index: number) => void
  onChange: (program: MarketProgram) => void
}) {
  const phase = program.phases[selected]
  const steps = totalSteps(program)

  function update(next: Phase) {
    onChange({ phases: program.phases.map((current, index) => index === selected ? next : current) })
  }

  function move(direction: -1 | 1) {
    const index = selected + direction
    if (index < 0 || index >= program.phases.length) return
    const phases = [...program.phases]
    ;[phases[index], phases[selected]] = [phases[selected], phases[index]]
    onChange({ phases })
    onSelect(index)
  }

  function remove() {
    const phases = program.phases.filter((_, index) => index !== selected)
    if (phases.length) {
      onChange({ phases })
      onSelect(Math.min(selected, phases.length - 1))
    }
  }

  function append() {
    if (program.phases.length >= maxPhases) return
    onChange({ phases: [...program.phases, newPhase('CALM')] })
    onSelect(program.phases.length)
  }

  return <div className="phase-editor">
    <div className="phase-controls">
      <div className="phase-list" role="group" aria-label="Market phases">
        {program.phases.map((item, index) => <button key={index} className="phase-button" type="button"
          aria-pressed={index === selected} onClick={() => onSelect(index)}>
          <i style={{ backgroundColor: phaseColors[item.kind] }} />
          <span>{phaseLabels[item.kind]}</span>
          <small>{item.steps || '—'} events</small>
        </button>)}
      </div>
      <div className="phase-actions">
        <button type="button" className="secondary small" onClick={append} disabled={program.phases.length >= maxPhases || steps > maxSteps - 48}><Plus size={14} /> Add phase</button>
        <button type="button" className="icon-btn" onClick={() => move(-1)} disabled={selected === 0} title="Move phase earlier" aria-label="Move phase earlier"><ArrowUp size={14} /></button>
        <button type="button" className="icon-btn" onClick={() => move(1)} disabled={selected >= program.phases.length - 1} title="Move phase later" aria-label="Move phase later"><ArrowDown size={14} /></button>
        <button type="button" className="icon-btn" onClick={remove} disabled={program.phases.length <= 1} title="Remove phase" aria-label="Remove phase"><Trash2 size={14} /></button>
      </div>
    </div>
    {phase && <PhaseSettings phase={phase} onChange={update} />}
  </div>
}

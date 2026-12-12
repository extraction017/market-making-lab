import { Bookmark, Compass, Download, Ellipsis, Grid2X2, Link2, SlidersHorizontal, Target } from 'lucide-react'

export function WorkbenchActions({ available, canPractice, blind, showSetup, onSetup, onPractice,
  onSweep, onStress, onSave, onShare, onExport }: {
  available: boolean
  canPractice: boolean
  blind: boolean
  showSetup: boolean
  onSetup: () => void
  onPractice: () => void
  onSweep: () => void
  onStress: () => void
  onSave: () => void
  onShare: () => void
  onExport: () => void
}) {
  return <div className="workbench-actions">
    <button className="secondary mobile-setup" aria-expanded={showSetup} aria-controls="workbench-setup" onClick={onSetup}>
      <SlidersHorizontal size={15} /> Setup
    </button>
    <button className="secondary" disabled={!available} onClick={onSweep} aria-label="Sweep this setup">
      <Grid2X2 size={15} /><span className="wide-label">Sweep this setup</span><span className="compact-label">Sweep</span>
    </button>
    <button className="secondary" disabled={!available} onClick={onSave} aria-label="Save replay">
      <Bookmark size={15} /><span className="wide-label">Save replay</span><span className="compact-label">Save</span>
    </button>
    <details className="session-menu" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
    }} onKeyDown={event => {
      if (event.key !== 'Escape') return
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }} onClick={event => {
      if (event.target instanceof Element && event.target.closest('button')) {
        event.currentTarget.open = false
        event.currentTarget.querySelector('summary')?.focus()
      }
    }}>
      <summary className="secondary" aria-label="More session actions"><Ellipsis size={18} /></summary>
      <div className="session-menu-items">
        <button disabled={!available} onClick={onStress}><Compass size={15} /> Stress this setup</button>
        <button disabled={!available} onClick={onShare}><Link2 size={15} /> Share replay</button>
        <button disabled={!available} onClick={onExport}><Download size={15} /> Export JSON</button>
        <button disabled={!canPractice} onClick={onPractice}><Target size={15} /> {blind ? 'Show results' : 'Practice blind'}</button>
      </div>
    </details>
  </div>
}

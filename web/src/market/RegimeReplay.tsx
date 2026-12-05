import { time, type Comparison } from '../model'
import { phaseColors, phaseLabels } from './program'

export function RegimeReplay({ data, tick, onSeek }: { data: Comparison; tick: number; onSeek: (tick: number) => void }) {
  const phases = data.market?.phases
  if (!phases) return null
  const event = data.baseline.points[tick]
  const phase = phases[event.regime]
  if (!phase) return null
  return <div className="regime-replay">
    <div><strong>{phaseLabels[phase.kind]}</strong>
      <span>{event.backgroundRefreshed ? 'Background refreshed before matching' : 'Existing background liquidity'}</span>
    </div>
    <div className="market-regime-track" role="group" aria-label="Replay market regimes">
      {phases.map((item, index) => {
        const start = phases.slice(0, index).reduce((sum, earlier) => sum + earlier.steps, 0)
        const label = phaseLabels[item.kind]
        return <button key={index} aria-label={'Jump to ' + label + ' at ' + time(start, data.tickMs)}
          aria-pressed={event.regime === index} style={{ borderColor: phaseColors[item.kind], flexGrow: item.steps }}
          onClick={() => onSeek(start)}>{label}</button>
      })}
    </div>
  </div>
}

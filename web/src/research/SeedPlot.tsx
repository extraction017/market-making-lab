import { format } from '../model'
import { delta, metrics, type Metric, type Observation } from './model'

interface Pair {
  seed: number
  difference: number | null
  baseline: Observation
  variant: Observation
}

export function pairSeeds(baselines: Observation[], variants: Observation[], metric: Metric): Pair[] {
  return variants.map((variant, index) => {
    const baseline = baselines[index]
    return { seed: variant.seed, baseline, variant, difference: delta(baseline, variant, metric) }
  })
}

export function SeedPlot({ pairs, metric, activeSeed, onSelect }: {
  pairs: Pair[]
  metric: Metric
  activeSeed: number | null
  onSelect: (seed: number) => void
}) {
  const known = pairs.flatMap(pair => pair.difference === null ? [] : [pair.difference])
  const low = Math.min(0, ...known)
  const high = Math.max(0, ...known)
  const range = high - low || 1
  const zero = high === low ? 50 : -low / range * 100
  const units = metrics[metric].unit

  return <figure className="seed-figure">
    <figcaption>{metrics[metric].label} difference by seed <small>Variant − Baseline · {units}</small></figcaption>
    {known.length ? <div className="seed-scroll">
      <div className="seed-plot" style={{ minWidth: Math.max(0, pairs.length * 19) }}>
        <div className="seed-zero" style={{ bottom: zero + '%' }} aria-hidden="true" />
        {pairs.map(pair => {
          const value = pair.difference
          const absolute = Math.abs(value ?? 0)
          const bottom = value !== null && value < 0 ? (value - low) / range * 100 : zero
          return <button type="button" key={pair.seed}
            className={pair.seed === activeSeed ? 'active' : undefined}
            aria-pressed={pair.seed === activeSeed}
            aria-label={'Seed ' + pair.seed + ', ' + (value === null ? 'unavailable' : format(value, 2, true) + ' ' + units)}
            title={'Seed ' + pair.seed + ' · ' + format(value, 2, true)}
            onClick={() => onSelect(pair.seed)}>
            <span className={value === null ? 'missing' : value < 0 ? 'below' : 'above'}
              style={{ bottom: bottom + '%', height: Math.max(absolute / range * 100, 2) + '%' }} />
          </button>
        })}
      </div>
    </div> : <p className="seed-empty">This metric needs an eligible value in both runs.</p>}
    <div className="seed-endpoints"><span>Seed {pairs[0]?.seed}</span><span>Seed {pairs.at(-1)?.seed}</span></div>
  </figure>
}

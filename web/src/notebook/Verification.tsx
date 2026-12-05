import { BadgeCheck, CircleAlert } from 'lucide-react'
import { type ReplayManifest } from '../model'

export function Verification({ actual, expected }: { actual: ReplayManifest; expected?: ReplayManifest }) {
  const sameVersion = expected?.version === actual.version
  const fields: { key: 'tapeSha256' | 'baselineSha256' | 'variantSha256'; label: string }[] = [
    { key: 'tapeSha256', label: 'Market tape' },
    { key: 'baselineSha256', label: 'Baseline run' },
    { key: 'variantSha256', label: 'Variant run' },
  ]
  const verified = sameVersion && fields.every(field => expected?.[field.key] === actual[field.key])

  return <details className="panel replay-manifest" open={expected !== undefined && !verified ? true : undefined}>
    <summary>
      <span>{expected && !verified ? <CircleAlert size={16} /> : <BadgeCheck size={16} />} Replay fingerprints</span>
      <span>{expected ? verified ? 'Verified' : 'Replay differs' : 'SHA-256 · format ' + actual.version}</span>
    </summary>
    <div className="manifest-body">
      <p>{expected && !sameVersion ? 'The replay recipe and this engine use different fingerprint formats.'
        : 'Fingerprints cover the market events and each run’s configuration, book state, executions and session metrics.'}</p>
      <dl>
        {fields.map(field => <div key={field.key}>
          <dt>{field.label}{expected && <small className={expected[field.key] === actual[field.key] && sameVersion ? 'positive' : 'negative'}>
            {sameVersion && expected[field.key] === actual[field.key] ? 'Match' : 'Differs'}
          </small>}</dt>
          <dd><code>{actual[field.key]}</code></dd>
          {expected && expected[field.key] !== actual[field.key] && <dd><span>Expected</span> <code>{expected[field.key]}</code></dd>}
        </div>)}
      </dl>
    </div>
  </details>
}

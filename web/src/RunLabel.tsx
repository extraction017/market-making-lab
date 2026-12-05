import { type RunKey } from './model'

export function RunLabel({ run }: { run: RunKey }) {
  return <span className={'run-label ' + run}><i />{run === 'baseline' ? 'Baseline' : 'Variant'}</span>
}

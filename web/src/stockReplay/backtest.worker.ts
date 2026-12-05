/// <reference lib="webworker" />

import { StockTape } from './tape'
import { simulate, type PairedTrace, type Policy, type RunTrace } from './backtest'

export type WorkerReply = { kind: 'progress'; value: number }
  | { kind: 'result'; trace: PairedTrace }
  | { kind: 'error'; message: string }

const worker = self as unknown as DedicatedWorkerGlobalScope

function buffers(run: RunTrace): ArrayBuffer[] {
  return [run.equity.buffer, run.inventory.buffer, run.bids.buffer, run.asks.buffer,
    run.fills.indices.buffer, run.fills.sizes.buffer, run.fills.prices.buffer] as ArrayBuffer[]
}

worker.addEventListener('message', (message: MessageEvent<{ buffer: ArrayBuffer; baseline: Policy; variant: Policy }>) => {
  const { buffer, baseline, variant } = message.data
  try {
    const tape = new StockTape(buffer)
    const a = simulate(tape, baseline, value => worker.postMessage({ kind: 'progress', value: value * 0.5 }))
    const b = simulate(tape, variant, value => worker.postMessage({ kind: 'progress', value: 0.5 + value * 0.5 }))
    const reply: WorkerReply = { kind: 'result', trace: { baseline: a, variant: b } }
    worker.postMessage(reply, [...buffers(a), ...buffers(b)])
  } catch (error) {
    worker.postMessage({ kind: 'error', message: (error as Error).message } satisfies WorkerReply)
  }
})

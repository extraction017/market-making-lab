import { Scale } from 'lucide-react'
import { useState } from 'react'
import { format, price, type Comparison, type Run, type RunKey } from '../model'
import { RunLabel } from '../RunLabel'

interface Execution {
  price: number
  available: number
  used: number
  edge: number
  fee: number
}

function calculate(run: Run, radius: number | null, bps: number) {
  const { terminal, metrics } = run
  const sell = terminal.inventory > 0
  const sign = sell ? -1 : 1
  const size = Math.abs(terminal.inventory)
  const levels = sell ? terminal.bids : terminal.asks
  const reference = terminal.reference
  const limit = radius === null ? null : reference + sign * radius
  const executions: Execution[] = []
  let left = size
  let gross = 0
  let fees = 0
  for (const level of levels) {
    if (left === 0 || (limit !== null && (level.price - limit) * sign > 0)) break
    const used = Math.min(left, level.size)
    const edge = used * sign * (reference - level.price)
    const fee = used * level.price * bps / 10_000
    executions.push({ price: level.price, available: level.size, used, edge, fee })
    left -= used
    gross += edge
    fees += fee
  }
  const adjusted = radius === null && bps === run.closeout.takerBps ? run.closeout.pnl : metrics.pnl + gross - fees
  return { size, left, side: sell ? 'Sell' : 'Buy', limit, executions, fees, gross, adjusted }
}

function CloseoutRun({ data, run, radius, fees }: { data: Comparison; run: RunKey; radius: number | null; fees: number }) {
  const start = data[run]
  const result = calculate(start, radius, fees)

  return <section className="trace-step closeout-run">
    <h3><RunLabel run={run} /><strong>{format(result.adjusted, 2, true)} tick × unit</strong></h3>
    <p>{result.size ? result.side + ' ' + result.size + ' units against terminal depth' : 'Flat inventory at the end of the session.'}</p>
    <dl className="trace-definitions">
      <div><dt>Marked session P&L</dt><dd>{format(start.metrics.pnl, 2, true)}</dd></div>
      <div><dt>Hypothetical execution edge</dt><dd>{format(result.gross, 2, true)}</dd></div>
      <div><dt>Hypothetical taker fee</dt><dd>{format(result.fees, 2)}</dd></div>
      <div><dt>Units closed</dt><dd>{result.size - result.left} / {result.size}</dd></div>
      <div><dt>Residual units at reference</dt><dd>{result.left}</dd></div>
      {result.size > 0 && result.limit !== null && <div><dt>Closeout limit</dt><dd>{price(result.limit)}</dd></div>}
    </dl>
    {result.executions.length > 0 && <details className="diagnostic-details">
      <summary>Inspect hypothetical executions</summary>
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Price</th><th scope="col">Available</th><th scope="col">Taken</th><th scope="col">Edge</th><th scope="col">Fee</th></tr></thead>
          <tbody>{result.executions.map(item => <tr key={item.price}>
            <td>{price(item.price)}</td><td>{item.available}</td><td>{item.used}</td>
            <td>{format(item.edge, 2, true)}</td><td>{format(item.fee, 2)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
  </section>
}

export function Closeout({ data }: { data: Comparison }) {
  const [radius, setRadius] = useState<number | null>(null)
  const [fees, setFees] = useState(data.baseline.closeout.takerBps)
  return <section className="trace-step closeout">
    <h3><Scale size={17} /> Terminal closeout estimate</h3>
    <p>Research uses all visible background depth and a {data.baseline.closeout.takerBps} bp taker fee. Any residual position stays marked at the final reference.</p>
    <div className="diagnostic-options">
      <label>Closeout limit distance <select value={radius ?? 'all'} onChange={event => setRadius(event.target.value === 'all' ? null : Number(event.target.value))}>
        {[2, 5, 10, 20].map(ticks => <option key={ticks} value={ticks}>{ticks} ticks</option>)}
        <option value="all">All visible prices</option>
      </select></label>
      <label>Taker fee <select value={fees} onChange={event => setFees(Number(event.target.value))}>
        {[0, 1, 3, 5].map(bps => <option key={bps} value={bps}>{bps} bps</option>)}
      </select></label>
    </div>
    <div className="trace-grid">
      <CloseoutRun run="baseline" data={data} radius={radius} fees={fees} />
      <CloseoutRun run="variant" data={data} radius={radius} fees={fees} />
    </div>
  </section>
}

import { type StockTape } from './tape'

export interface ReplayPosition {
  stamp: number
  index: number
}

export const speeds = [0.01, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60]

export function positionAt(tape: StockTape, stamp: number): ReplayPosition {
  const clamped = Math.round(Math.max(tape.start, Math.min(tape.end, stamp)))
  return { stamp: clamped, index: tape.at(clamped) }
}

export function eventAt(tape: StockTape, index: number): ReplayPosition {
  const i = Math.max(0, Math.min(tape.header.events - 1, index))
  return { stamp: tape.stamp(i), index: i }
}

export function openStamp(tape: StockTape, stamp: number, direction: -1 | 1) {
  if (tape.sessionAt(stamp)) return stamp
  const sessions = tape.header.sessions
  if (direction === 1) return sessions.find(session => session.open >= stamp)?.open ?? tape.end
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (sessions[i].close <= stamp) return sessions[i].close - 1
  }
  return tape.start
}

export function advance(tape: StockTape, stamp: number, elapsed: number, skipClosed: boolean) {
  if (!skipClosed) return Math.min(tape.end, stamp + elapsed)
  let time = stamp
  let remaining = elapsed
  for (const session of tape.header.sessions) {
    const close = Math.min(tape.end, session.close)
    if (time >= close) continue
    time = Math.max(time, session.open)
    const available = close - time
    if (remaining < available) return time + remaining
    time = close
    remaining -= available
  }
  return tape.end
}

export function neighboringSession(tape: StockTape, stamp: number, direction: -1 | 1) {
  const sessions = tape.header.sessions
  const current = tape.sessionAt(stamp)
  if (!current) return openStamp(tape, stamp, direction)
  const next = sessions[sessions.indexOf(current) + direction]
  return next ? Math.min(tape.end, next.close - 1, next.open + stamp - current.open) : stamp
}

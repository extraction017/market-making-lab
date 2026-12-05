import { useEffect, useRef, useState } from 'react'
import { type StockTape } from './tape'
import { advance, eventAt, neighboringSession, openStamp, positionAt, type ReplayPosition } from './clock'

export function useReplayClock(tape: StockTape, active: boolean) {
  const [cursor, setCursor] = useState(() => positionAt(tape, tape.start))
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [skipClosed, setSkipClosed] = useState(true)
  const latest = useRef(cursor)

  function setPosition(next: ReplayPosition) {
    latest.current = next
    setCursor(next)
  }

  useEffect(() => {
    if (!active) setPlaying(false)
  }, [active])

  useEffect(() => {
    function pauseWhenHidden() {
      if (document.hidden) setPlaying(false)
    }
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden)
  }, [])

  useEffect(() => {
    if (!active || !playing) return
    let frame = 0
    let previous = performance.now()
    // Keep fractional time between paints even at 0.01×. Round only the displayed position.
    let clock = latest.current.stamp
    function update(now: number) {
      if (now - previous >= 40) {
        clock = advance(tape, clock, (now - previous) * speed * 1000, skipClosed)
        previous = now
        setPosition(positionAt(tape, clock))
        if (clock >= tape.end) {
          setPlaying(false)
          return
        }
      }
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [active, playing, skipClosed, speed, tape])

  function seek(stamp: number) {
    setPlaying(false)
    setPosition(positionAt(tape, stamp))
  }

  function step(direction: -1 | 1) {
    setPlaying(false)
    const next = direction === -1 && cursor.index >= 0 && tape.stamp(cursor.index) < cursor.stamp
      ? cursor.index : cursor.index + direction
    if (next >= 0 && next < tape.header.events) setPosition(eventAt(tape, next))
  }

  function chooseEvent(index: number) {
    setPlaying(false)
    if (index >= 0 && index < tape.header.events) setPosition(eventAt(tape, index))
  }

  function jump(delta: number) {
    const next = cursor.stamp + delta
    seek(skipClosed ? openStamp(tape, next, delta < 0 ? -1 : 1) : next)
  }

  function jumpSession(direction: -1 | 1) {
    seek(neighboringSession(tape, cursor.stamp, direction))
  }

  function toggle() {
    if (!playing && cursor.stamp >= tape.end) setPosition(positionAt(tape, tape.start))
    setPlaying(!playing)
  }

  return { cursor, playing, speed, setSpeed, skipClosed, setSkipClosed, seek, step, chooseEvent, jump, jumpSession, toggle }
}

export type ReplayClock = ReturnType<typeof useReplayClock>

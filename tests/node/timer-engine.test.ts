import { describe, expect, it } from 'vitest'
import { TimerEngine } from '../../src/main/timer-engine'
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/shared/settings'
import type { Settings, TimerCompletionEvent } from '../../src/shared/types'

const MINUTE = 60_000
const FOCUS = 25 * MINUTE

function settings(overrides: Partial<Settings> = {}): Settings {
  return sanitizeSettings({ ...DEFAULT_SETTINGS, ...overrides })
}

function finishCurrentPhase(engine: TimerEngine, startAt: number): TimerCompletionEvent {
  engine.start(startAt)
  const { durationMs } = engine.getSnapshot(startAt)
  const event = engine.tick(startAt + durationMs)
  if (!event) throw new Error('Expected the phase to complete')
  return event
}

describe('TimerEngine defaults and controls', () => {
  it('starts with a 25-minute idle focus phase and a 4-session cycle', () => {
    const engine = new TimerEngine(settings())

    expect(engine.getSnapshot(0)).toEqual({
      phase: 'focus',
      status: 'idle',
      durationMs: FOCUS,
      remainingMs: FOCUS,
      cycleProgress: 0,
      longBreakInterval: 4,
      nextPhase: 'shortBreak',
    })
    expect(engine.isRunning).toBe(false)
  })

  it('uses wall-clock deadlines so start, pause and resume stay accurate', () => {
    const engine = new TimerEngine(settings())
    const t0 = 1_000_000

    engine.start(t0)
    expect(engine.isRunning).toBe(true)
    expect(engine.getSnapshot(t0)).toMatchObject({ status: 'running', remainingMs: FOCUS })
    expect(engine.getSnapshot(t0 + 60_000).remainingMs).toBe(24 * MINUTE)

    engine.pause(t0 + 60_000)
    expect(engine.getSnapshot(t0 + 5 * MINUTE)).toMatchObject({
      status: 'paused',
      remainingMs: 24 * MINUTE,
    })

    const resumeAt = t0 + 10 * MINUTE
    engine.start(resumeAt)
    expect(engine.getSnapshot(resumeAt + 12 * MINUTE).remainingMs).toBe(12 * MINUTE)
    expect(engine.tick(resumeAt + 24 * MINUTE - 1)).toBeNull()
    expect(engine.tick(resumeAt + 24 * MINUTE)).toMatchObject({
      completedPhase: 'focus',
      nextPhase: 'shortBreak',
      autoStarted: false,
      completedDurationMs: FOCUS,
    })
  })

  it('ignores start while running, pause while not running and allows toggling', () => {
    const engine = new TimerEngine(settings())

    engine.pause(0)
    expect(engine.getSnapshot().status).toBe('idle')

    engine.start(0)
    engine.start(5 * MINUTE)
    // The second start was ignored, so time kept running from the first call.
    expect(engine.getSnapshot(5 * MINUTE).remainingMs).toBe(20 * MINUTE)

    engine.toggle(5 * MINUTE)
    expect(engine.getSnapshot(5 * MINUTE).status).toBe('paused')
    engine.toggle(6 * MINUTE)
    expect(engine.getSnapshot(6 * MINUTE).status).toBe('running')
  })

  it('clamps the remaining time to the full duration if the clock moves backwards', () => {
    const engine = new TimerEngine(settings())
    engine.start(10_000)
    expect(engine.getSnapshot(0).remainingMs).toBe(FOCUS)
  })

  it('resets to the current phase duration and applies new settings after a reset', () => {
    const engine = new TimerEngine(settings())
    engine.start(0)
    engine.pause(5 * MINUTE)
    engine.updateSettings(settings({ focusMinutes: 30 }))

    expect(engine.getSnapshot(5 * MINUTE)).toMatchObject({
      status: 'paused',
      durationMs: FOCUS,
      remainingMs: 20 * MINUTE,
    })

    engine.reset()
    expect(engine.getSnapshot(5 * MINUTE)).toMatchObject({
      status: 'idle',
      durationMs: 30 * MINUTE,
      remainingMs: 30 * MINUTE,
    })
    expect(engine.tick(60 * MINUTE)).toBeNull()
  })
})

describe('TimerEngine natural completion', () => {
  it('moves to a ready short break without auto-starting when auto-start is off', () => {
    const engine = new TimerEngine(settings())
    const completeAt = FOCUS

    engine.start(0)
    const event = engine.tick(completeAt)

    expect(event).toEqual({
      completedPhase: 'focus',
      nextPhase: 'shortBreak',
      autoStarted: false,
      completedDurationMs: FOCUS,
    })
    expect(engine.getSnapshot(completeAt)).toMatchObject({
      phase: 'shortBreak',
      status: 'idle',
      durationMs: 5 * MINUTE,
      remainingMs: 5 * MINUTE,
      cycleProgress: 1,
      nextPhase: 'focus',
    })
    // A completion is emitted exactly once.
    expect(engine.tick(completeAt)).toBeNull()
    expect(engine.tick(completeAt + 10 * MINUTE)).toBeNull()
  })

  it('returns to a ready focus phase when a break ends, keeping cycle progress', () => {
    const engine = new TimerEngine(settings())
    const breakDoneAt = FOCUS + 5 * MINUTE

    finishCurrentPhase(engine, 0)
    engine.start(FOCUS)
    const event = engine.tick(breakDoneAt)

    expect(event).toEqual({
      completedPhase: 'shortBreak',
      nextPhase: 'focus',
      autoStarted: false,
      completedDurationMs: 5 * MINUTE,
    })
    expect(engine.getSnapshot(breakDoneAt)).toMatchObject({
      phase: 'focus',
      status: 'idle',
      remainingMs: FOCUS,
      cycleProgress: 1,
      nextPhase: 'shortBreak',
    })
  })

  it('auto-starts only the break when only autoStartBreaks is enabled', () => {
    const engine = new TimerEngine(settings({ autoStartBreaks: true }))

    engine.start(0)
    const event = engine.tick(FOCUS)

    expect(event).toMatchObject({ autoStarted: true, nextPhase: 'shortBreak' })
    expect(engine.getSnapshot(FOCUS)).toMatchObject({
      phase: 'shortBreak',
      status: 'running',
      remainingMs: 5 * MINUTE,
    })

    const breakEvent = engine.tick(FOCUS + 5 * MINUTE)
    expect(breakEvent).toMatchObject({
      completedPhase: 'shortBreak',
      nextPhase: 'focus',
      autoStarted: false,
    })
    expect(engine.getSnapshot(FOCUS + 5 * MINUTE)).toMatchObject({
      phase: 'focus',
      status: 'idle',
      remainingMs: FOCUS,
    })
  })

  it('auto-starts only focus when only autoStartFocus is enabled', () => {
    const engine = new TimerEngine(settings({ autoStartFocus: true }))

    finishCurrentPhase(engine, 0)
    expect(engine.getSnapshot(FOCUS)).toMatchObject({ phase: 'shortBreak', status: 'idle' })

    engine.start(FOCUS)
    const event = engine.tick(FOCUS + 5 * MINUTE)
    expect(event).toMatchObject({
      completedPhase: 'shortBreak',
      nextPhase: 'focus',
      autoStarted: true,
    })
    expect(engine.getSnapshot(FOCUS + 5 * MINUTE)).toMatchObject({
      phase: 'focus',
      status: 'running',
      remainingMs: FOCUS,
    })
  })

  it('auto-starts a full chain when both auto-start options are enabled', () => {
    const engine = new TimerEngine(
      settings({ autoStartBreaks: true, autoStartFocus: true, shortBreakMinutes: 5 }),
    )

    engine.start(0)
    expect(engine.tick(FOCUS)).toMatchObject({ autoStarted: true, nextPhase: 'shortBreak' })
    expect(engine.tick(FOCUS + 5 * MINUTE)).toMatchObject({
      completedPhase: 'shortBreak',
      autoStarted: true,
      nextPhase: 'focus',
    })
    expect(engine.getSnapshot(FOCUS + 5 * MINUTE)).toMatchObject({
      phase: 'focus',
      status: 'running',
      cycleProgress: 1,
    })
  })

  it('applies new durations and auto-start settings at the next phase boundary', () => {
    const engine = new TimerEngine(settings())
    engine.start(0)
    engine.updateSettings(
      settings({ focusMinutes: 40, shortBreakMinutes: 8, autoStartBreaks: true }),
    )

    expect(engine.getSnapshot(10 * MINUTE)).toMatchObject({
      durationMs: FOCUS,
      remainingMs: 15 * MINUTE,
    })

    const event = engine.tick(FOCUS)
    expect(event).toMatchObject({
      completedDurationMs: FOCUS,
      nextPhase: 'shortBreak',
      autoStarted: true,
    })
    expect(engine.getSnapshot(FOCUS)).toMatchObject({
      phase: 'shortBreak',
      status: 'running',
      durationMs: 8 * MINUTE,
      remainingMs: 8 * MINUTE,
    })
  })

  it('starts an auto-started phase at completion time, not at the missed deadline', () => {
    const engine = new TimerEngine(settings({ autoStartBreaks: true }))
    const observedAt = FOCUS + 10 * MINUTE

    engine.start(0)
    expect(engine.tick(observedAt)).toMatchObject({ autoStarted: true })
    expect(engine.getSnapshot(observedAt)).toMatchObject({
      phase: 'shortBreak',
      status: 'running',
      remainingMs: 5 * MINUTE,
    })
    expect(engine.tick(observedAt + 4 * MINUTE)).toBeNull()
    expect(engine.tick(observedAt + 5 * MINUTE)).toMatchObject({
      completedPhase: 'shortBreak',
    })
  })
})

describe('TimerEngine long-break cycle', () => {
  it('enters a long break after the configured number of focus sessions and then resets', () => {
    const engine = new TimerEngine(settings({ longBreakInterval: 2 }))
    let cursor = 0

    let event = finishCurrentPhase(engine, cursor)
    expect(event.nextPhase).toBe('shortBreak')
    expect(engine.getSnapshot(cursor + FOCUS).cycleProgress).toBe(1)
    cursor += FOCUS

    event = finishCurrentPhase(engine, cursor)
    expect(event).toMatchObject({
      completedPhase: 'shortBreak',
      nextPhase: 'focus',
      autoStarted: false,
    })
    cursor += 5 * MINUTE
    expect(engine.getSnapshot(cursor).cycleProgress).toBe(1)

    event = finishCurrentPhase(engine, cursor)
    expect(event.nextPhase).toBe('longBreak')
    cursor += FOCUS
    expect(engine.getSnapshot(cursor)).toMatchObject({
      phase: 'longBreak',
      status: 'idle',
      durationMs: 15 * MINUTE,
      remainingMs: 15 * MINUTE,
      cycleProgress: 2,
      nextPhase: 'focus',
    })

    event = finishCurrentPhase(engine, cursor)
    expect(event).toMatchObject({
      completedPhase: 'longBreak',
      nextPhase: 'focus',
      autoStarted: false,
      completedDurationMs: 15 * MINUTE,
    })
    cursor += 15 * MINUTE
    expect(engine.getSnapshot(cursor)).toMatchObject({
      phase: 'focus',
      status: 'idle',
      cycleProgress: 0,
      nextPhase: 'shortBreak',
    })
  })

  it('uses the updated interval immediately and clamps existing cycle progress', () => {
    const engine = new TimerEngine(
      settings({ longBreakInterval: 4, autoStartBreaks: true, autoStartFocus: true }),
    )
    engine.start(0)
    engine.tick(FOCUS)
    expect(engine.getSnapshot(FOCUS).cycleProgress).toBe(1)

    engine.updateSettings(
      settings({ longBreakInterval: 2, autoStartBreaks: true, autoStartFocus: true }),
    )
    expect(engine.getSnapshot(FOCUS)).toMatchObject({
      longBreakInterval: 2,
      cycleProgress: 1,
    })

    engine.tick(FOCUS + 5 * MINUTE)
    expect(engine.getSnapshot(FOCUS + 5 * MINUTE)).toMatchObject({
      phase: 'focus',
      status: 'running',
      cycleProgress: 1,
    })

    engine.tick(FOCUS + 5 * MINUTE + FOCUS)
    expect(engine.getSnapshot(FOCUS + 5 * MINUTE + FOCUS)).toMatchObject({
      phase: 'longBreak',
      cycleProgress: 2,
    })
  })
})

describe('TimerEngine skip and manual phase changes', () => {
  it('does not count skipped focus, auto-start, or trigger a long break', () => {
    const engine = new TimerEngine(
      settings({ autoStartBreaks: true, autoStartFocus: true, longBreakInterval: 2 }),
    )

    finishCurrentPhase(engine, 0)
    engine.start(FOCUS)

    // Completing one focus and its short break leaves progress at 1.
    engine.tick(FOCUS + 5 * MINUTE)
    expect(engine.getSnapshot(FOCUS + 5 * MINUTE).cycleProgress).toBe(1)

    engine.start(FOCUS + 5 * MINUTE)
    engine.skip()

    expect(engine.getSnapshot()).toMatchObject({
      phase: 'shortBreak',
      status: 'idle',
      remainingMs: 5 * MINUTE,
      cycleProgress: 1,
      nextPhase: 'focus',
    })
    expect(engine.tick(FOCUS + 20 * MINUTE)).toBeNull()

    engine.skip()
    expect(engine.getSnapshot()).toMatchObject({
      phase: 'focus',
      status: 'idle',
      remainingMs: FOCUS,
      cycleProgress: 1,
      nextPhase: 'longBreak',
    })
  })

  it('closes the cycle when skipping a due long break', () => {
    const engine = new TimerEngine(settings({ longBreakInterval: 2, autoStartBreaks: true }))
    let cursor = 0

    // Complete focus, skip the short break, complete focus -> long break is due.
    finishCurrentPhase(engine, cursor)
    cursor += FOCUS
    engine.skip()
    engine.updateSettings(settings({ longBreakInterval: 2 }))
    finishCurrentPhase(engine, cursor)
    cursor += FOCUS
    expect(engine.getSnapshot(cursor)).toMatchObject({
      phase: 'longBreak',
      cycleProgress: 2,
    })

    engine.skip()
    expect(engine.getSnapshot()).toMatchObject({
      phase: 'focus',
      status: 'idle',
      cycleProgress: 0,
      nextPhase: 'shortBreak',
    })
  })

  it('switches phase manually, stops a running timer, and returns whether anything changed', () => {
    const engine = new TimerEngine(settings())
    engine.start(0)

    expect(engine.setPhase('focus')).toBe(false)
    expect(engine.getSnapshot(1000).status).toBe('running')

    expect(engine.setPhase('shortBreak')).toBe(true)
    expect(engine.getSnapshot(1000)).toMatchObject({
      phase: 'shortBreak',
      status: 'idle',
      remainingMs: 5 * MINUTE,
      durationMs: 5 * MINUTE,
    })
    expect(engine.tick(60 * MINUTE)).toBeNull()
  })

  it('keeps cycle progress when moving to focus before the cycle is complete', () => {
    const engine = new TimerEngine(settings({ longBreakInterval: 2 }))
    let cursor = 0

    finishCurrentPhase(engine, cursor)
    cursor += FOCUS
    finishCurrentPhase(engine, cursor)
    cursor += 5 * MINUTE
    expect(engine.getSnapshot(cursor).cycleProgress).toBe(1)

    engine.setPhase('shortBreak')
    engine.setPhase('focus')
    expect(engine.getSnapshot().cycleProgress).toBe(1)
    expect(engine.getSnapshot().nextPhase).toBe('longBreak')
  })

  it('resets cycle progress when leaving a long break or a complete cycle for focus', () => {
    const engine = new TimerEngine(settings({ longBreakInterval: 2 }))
    let cursor = 0

    finishCurrentPhase(engine, cursor)
    cursor += FOCUS
    finishCurrentPhase(engine, cursor)
    cursor += 5 * MINUTE
    finishCurrentPhase(engine, cursor)
    cursor += FOCUS
    expect(engine.getSnapshot(cursor)).toMatchObject({
      phase: 'longBreak',
      cycleProgress: 2,
    })

    engine.setPhase('focus')
    expect(engine.getSnapshot().cycleProgress).toBe(0)

    engine.setPhase('longBreak')
    engine.setPhase('focus')
    expect(engine.getSnapshot().cycleProgress).toBe(0)
  })

  it('resets the cycle when a long break is taken early', () => {
    const engine = new TimerEngine(settings({ longBreakInterval: 4 }))
    engine.setPhase('longBreak')
    engine.start(0)
    const event = engine.tick(15 * MINUTE)

    expect(event).toMatchObject({ completedPhase: 'longBreak', nextPhase: 'focus' })
    expect(engine.getSnapshot(15 * MINUTE).cycleProgress).toBe(0)
  })
})

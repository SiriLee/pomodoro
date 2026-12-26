import { phaseDurationMs } from '../shared/settings'
import type {
  Settings,
  TimerCompletionEvent,
  TimerPhase,
  TimerState,
  TimerStatus,
} from '../shared/types'

/**
 * Wall-clock driven Pomodoro state machine. It never owns timers itself: callers pass
 * `now` so the engine is deterministic and easy to test.
 *
 * Cycle model: `cycleProgress` counts completed focus sessions in the current cycle.
 * Completing (or skipping) a long break closes the cycle. If a cycle is already complete
 * and any other break is taken, returning to focus also closes that cycle.
 */
export class TimerEngine {
  private settings: Settings
  private phase: TimerPhase = 'focus'
  private status: TimerStatus = 'idle'
  private durationMs: number
  private remainingMs: number
  private endsAt: number | null = null
  private cycleProgress = 0

  constructor(settings: Settings) {
    this.settings = { ...settings }
    this.durationMs = phaseDurationMs(this.settings, this.phase)
    this.remainingMs = this.durationMs
  }

  get isRunning(): boolean {
    return this.status === 'running'
  }

  getSnapshot(now: number = Date.now()): TimerState {
    return {
      phase: this.phase,
      status: this.status,
      durationMs: this.durationMs,
      remainingMs: this.remainingMsAt(now),
      cycleProgress: this.cycleProgress,
      longBreakInterval: this.settings.longBreakInterval,
      nextPhase: this.peekNextPhase(),
    }
  }

  start(now: number = Date.now()): void {
    if (this.status === 'running') return

    if (this.status !== 'paused' || this.remainingMs <= 0) {
      this.durationMs = phaseDurationMs(this.settings, this.phase)
      this.remainingMs = this.durationMs
    }

    this.status = 'running'
    this.endsAt = now + this.remainingMs
  }

  pause(now: number = Date.now()): void {
    if (this.status !== 'running') return

    this.remainingMs = this.remainingMsAt(now)
    this.endsAt = null
    this.status = 'paused'
  }

  toggle(now: number = Date.now()): void {
    if (this.status === 'running') this.pause(now)
    else this.start(now)
  }

  reset(): void {
    this.status = 'idle'
    this.endsAt = null
    this.durationMs = phaseDurationMs(this.settings, this.phase)
    this.remainingMs = this.durationMs
  }

  /**
   * Skips the current phase without counting it and without auto-starting the next one.
   * A skipped focus session never triggers a long break by itself.
   */
  skip(): void {
    if (this.phase === 'focus') {
      this.enterPhase('shortBreak', false, 0)
      return
    }

    if (this.phase === 'longBreak' || this.cycleProgress >= this.settings.longBreakInterval) {
      this.cycleProgress = 0
    }
    this.enterPhase('focus', false, 0)
  }

  setPhase(phase: TimerPhase): boolean {
    if (phase === this.phase) return false

    if (phase === 'focus') {
      // Moving to focus after a long break, or after any break once the cycle is complete,
      // starts a fresh cycle.
      if (this.phase === 'longBreak' || this.cycleProgress >= this.settings.longBreakInterval) {
        this.cycleProgress = 0
      }
    }

    this.enterPhase(phase, false, 0)
    return true
  }

  /**
   * Applies new settings. Durations of a running or paused phase are intentionally kept
   * so an in-progress session never jumps; the new durations begin with the next phase or
   * reset. An idle phase picks up new durations immediately.
   */
  updateSettings(settings: Settings): void {
    this.settings = { ...settings }
    this.cycleProgress = Math.min(this.cycleProgress, this.settings.longBreakInterval)

    if (this.status === 'idle') {
      this.durationMs = phaseDurationMs(this.settings, this.phase)
      this.remainingMs = this.durationMs
    }
  }

  /**
   * Completes the running phase when its deadline has passed. Returns an event exactly
   * once per completion; callers should invoke this frequently while running.
   */
  tick(now: number = Date.now()): TimerCompletionEvent | null {
    if (this.status !== 'running' || this.endsAt === null || now < this.endsAt) return null

    const completedPhase = this.phase
    const completedDurationMs = this.durationMs
    let nextPhase: TimerPhase
    let autoStarted: boolean

    if (completedPhase === 'focus') {
      this.cycleProgress = Math.min(this.settings.longBreakInterval, this.cycleProgress + 1)
      nextPhase = this.cycleProgress >= this.settings.longBreakInterval ? 'longBreak' : 'shortBreak'
      autoStarted = this.settings.autoStartBreaks
      this.enterPhase(nextPhase, autoStarted, now)
    } else {
      if (completedPhase === 'longBreak' || this.cycleProgress >= this.settings.longBreakInterval) {
        this.cycleProgress = 0
      }
      nextPhase = 'focus'
      autoStarted = this.settings.autoStartFocus
      this.enterPhase(nextPhase, autoStarted, now)
    }

    return { completedPhase, nextPhase, autoStarted, completedDurationMs }
  }

  private enterPhase(phase: TimerPhase, autoStart: boolean, now: number): void {
    this.phase = phase
    this.durationMs = phaseDurationMs(this.settings, phase)
    this.remainingMs = this.durationMs

    if (autoStart) {
      this.status = 'running'
      this.endsAt = now + this.durationMs
    } else {
      this.status = 'idle'
      this.endsAt = null
    }
  }

  private peekNextPhase(): TimerPhase {
    if (this.phase !== 'focus') return 'focus'
    return this.cycleProgress + 1 >= this.settings.longBreakInterval ? 'longBreak' : 'shortBreak'
  }

  private remainingMsAt(now: number): number {
    if (this.status !== 'running' || this.endsAt === null) return this.remainingMs

    // Clamp to the full duration so a backwards system-clock adjustment cannot overfill
    // the progress ring.
    return Math.min(this.durationMs, Math.max(0, this.endsAt - now))
  }
}

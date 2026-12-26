export const TIMER_PHASES = ['focus', 'shortBreak', 'longBreak'] as const

export type TimerPhase = (typeof TIMER_PHASES)[number]

export type TimerStatus = 'idle' | 'running' | 'paused'

/** Window presentation: the full timer screen or the compact floating bar. */
export type WindowMode = 'full' | 'mini'

export interface Settings {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  longBreakInterval: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
  soundEnabled: boolean
  notificationsEnabled: boolean
  minimizeToTray: boolean
  alwaysOnTop: boolean
  launchAtLogin: boolean
}

export interface DailyStats {
  /** Local calendar date in YYYY-MM-DD form. */
  date: string
  completedSessions: number
  focusMinutes: number
}

export interface TimerState {
  phase: TimerPhase
  status: TimerStatus
  durationMs: number
  remainingMs: number
  /** Completed focus sessions in the current long-break cycle. */
  cycleProgress: number
  longBreakInterval: number
  nextPhase: TimerPhase
}

export interface AppSnapshot extends TimerState {
  settings: Settings
  stats: DailyStats
  appVersion: string
  windowMode: WindowMode
}

export interface TimerCompletionEvent {
  completedPhase: TimerPhase
  nextPhase: TimerPhase
  autoStarted: boolean
  completedDurationMs: number
}

export function isTimerPhase(value: unknown): value is TimerPhase {
  return typeof value === 'string' && (TIMER_PHASES as readonly string[]).includes(value)
}

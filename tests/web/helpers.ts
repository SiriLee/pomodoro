import { vi } from 'vitest'
import type { PomodoroApi } from '../../src/shared/api'
import { DEFAULT_SETTINGS, phaseDurationMs } from '../../src/shared/settings'
import type {
  AppSnapshot,
  Settings,
  TimerCompletionEvent,
  TimerPhase,
} from '../../src/shared/types'
import type { UpdateState } from '../../src/shared/updates'

export const DEFAULT_SNAPSHOT: AppSnapshot = {
  phase: 'focus',
  status: 'idle',
  durationMs: 25 * 60_000,
  remainingMs: 25 * 60_000,
  cycleProgress: 0,
  longBreakInterval: 4,
  nextPhase: 'shortBreak',
  settings: { ...DEFAULT_SETTINGS },
  stats: { date: '2026-12-26', completedSessions: 0, focusMinutes: 0 },
  appVersion: '1.0.0',
  windowMode: 'full',
}

export const DEFAULT_UPDATE_STATE: UpdateState = {
  status: 'disabled',
  currentVersion: '1.0.0',
  version: null,
  percent: null,
  message: null,
  reason: 'development',
}

type StateListener = (snapshot: AppSnapshot) => void
type CompletionListener = (event: TimerCompletionEvent) => void
type UpdateListener = (state: UpdateState) => void

export interface MockPomodoroApi extends PomodoroApi {
  emitState(next: Partial<AppSnapshot>): void
  emitCompletion(event: TimerCompletionEvent): void
  emitUpdateState(next: UpdateState): void
}

/**
 * In-memory stand-in for the preload bridge. Settings commands apply and push state so
 * the settings panel can be tested end to end without Electron.
 */
export function createMockApi(
  initial: Partial<AppSnapshot> = {},
  initialUpdateState: UpdateState = DEFAULT_UPDATE_STATE,
): MockPomodoroApi {
  let current: AppSnapshot = {
    ...DEFAULT_SNAPSHOT,
    ...initial,
    settings: { ...(initial.settings ?? DEFAULT_SNAPSHOT.settings) },
    stats: { ...(initial.stats ?? DEFAULT_SNAPSHOT.stats) },
  }
  let currentUpdateState: UpdateState = { ...initialUpdateState }
  const stateListeners = new Set<StateListener>()
  const completionListeners = new Set<CompletionListener>()
  const updateListeners = new Set<UpdateListener>()

  const emitState = (next: Partial<AppSnapshot>) => {
    current = {
      ...current,
      ...next,
      settings: next.settings ? { ...next.settings } : current.settings,
      stats: next.stats ? { ...next.stats } : current.stats,
    }
    for (const listener of [...stateListeners]) listener(current)
  }

  const emitCompletion = (event: TimerCompletionEvent) => {
    for (const listener of [...completionListeners]) listener(event)
  }

  const emitUpdateState = (next: UpdateState) => {
    currentUpdateState = { ...next }
    for (const listener of [...updateListeners]) listener(currentUpdateState)
  }

  const updateSettings = async (patch: Partial<Settings>): Promise<Settings> => {
    const next = { ...current.settings, ...patch }
    applySettings(next)
    return next
  }

  const resetSettings = async (): Promise<Settings> => {
    const next = { ...DEFAULT_SETTINGS }
    applySettings(next)
    return next
  }

  const applySettings = (next: Settings) => {
    const patch: Partial<AppSnapshot> = {
      settings: next,
      longBreakInterval: next.longBreakInterval,
    }
    if (current.phase === 'focus') {
      patch.nextPhase =
        current.cycleProgress + 1 >= next.longBreakInterval ? 'longBreak' : 'shortBreak'
    }
    if (current.status === 'idle') {
      const durationMs = phaseDurationMs(next, current.phase)
      patch.durationMs = durationMs
      patch.remainingMs = durationMs
    }
    emitState(patch)
  }

  const setPhase = async (phase: TimerPhase): Promise<void> => {
    const durationMs = phaseDurationMs(current.settings, phase)
    emitState({
      phase,
      status: 'idle',
      durationMs,
      remainingMs: durationMs,
      nextPhase: phase === 'focus' ? current.nextPhase : 'focus',
    })
  }

  const setMiniMode = async (enabled: boolean): Promise<void> => {
    emitState({ windowMode: enabled ? 'mini' : 'full' })
  }

  return {
    getSnapshot: vi.fn(async () => current),
    onStateChanged: vi.fn((listener: StateListener) => {
      stateListeners.add(listener)
      return () => {
        stateListeners.delete(listener)
      }
    }),
    onPhaseCompleted: vi.fn((listener: CompletionListener) => {
      completionListeners.add(listener)
      return () => {
        completionListeners.delete(listener)
      }
    }),
    startTimer: vi.fn(async () => undefined),
    pauseTimer: vi.fn(async () => undefined),
    toggleTimer: vi.fn(async () => undefined),
    resetTimer: vi.fn(async () => undefined),
    skipPhase: vi.fn(async () => undefined),
    setPhase: vi.fn(setPhase),
    updateSettings: vi.fn(updateSettings),
    resetSettings: vi.fn(resetSettings),
    minimizeWindow: vi.fn(async () => undefined),
    closeWindow: vi.fn(async () => undefined),
    setMiniMode: vi.fn(setMiniMode),
    getUpdateState: vi.fn(async () => currentUpdateState),
    onUpdateStateChanged: vi.fn((listener: UpdateListener) => {
      updateListeners.add(listener)
      return () => {
        updateListeners.delete(listener)
      }
    }),
    checkForUpdates: vi.fn(async () => undefined),
    installUpdate: vi.fn(async () => undefined),
    emitState,
    emitCompletion,
    emitUpdateState,
  }
}

export function installMockApi(
  initial: Partial<AppSnapshot> = {},
  initialUpdateState: UpdateState = DEFAULT_UPDATE_STATE,
): MockPomodoroApi {
  const api = createMockApi(initial, initialUpdateState)
  window.pomodoro = api
  return api
}

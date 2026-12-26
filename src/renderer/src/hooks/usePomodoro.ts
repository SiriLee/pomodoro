import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppSnapshot, Settings, TimerPhase } from '@shared/types'
import { playCompletionChime } from '../audio'

export interface PomodoroActions {
  toggle(): Promise<void>
  reset(): Promise<void>
  skip(): Promise<void>
  setPhase(phase: TimerPhase): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<void>
  resetSettings(): Promise<void>
  minimizeWindow(): Promise<void>
  closeWindow(): Promise<void>
  setMiniMode(enabled: boolean): Promise<void>
}

export interface PomodoroController {
  snapshot: AppSnapshot | null
  actions: PomodoroActions
}

/**
 * Bridges the renderer to the main-process timer. State is always pushed from main, so
 * the UI never owns timing and stays correct even while the window is hidden in the tray.
 */
export function usePomodoro(): PomodoroController {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null)
  const snapshotRef = useRef<AppSnapshot | null>(null)

  useEffect(() => {
    const api = window.pomodoro
    if (!api) {
      console.error('The preload bridge is unavailable')
      return
    }

    let disposed = false
    let receivedPush = false

    const apply = (next: AppSnapshot) => {
      snapshotRef.current = next
      if (!disposed) setSnapshot(next)
    }

    const offState = api.onStateChanged((next) => {
      receivedPush = true
      apply(next)
    })
    const offCompletion = api.onPhaseCompleted((event) => {
      if (snapshotRef.current?.settings.soundEnabled) {
        playCompletionChime(event.completedPhase)
      }
    })

    void api
      .getSnapshot()
      .then((initial) => {
        // A pushed state is newer than the initial request; never overwrite it with stale data.
        if (!receivedPush) apply(initial)
      })
      .catch((error: unknown) => {
        console.error('Failed to load the initial timer state', error)
      })

    return () => {
      disposed = true
      offState()
      offCompletion()
    }
  }, [])

  const run = useCallback(async (operation: () => Promise<void>) => {
    try {
      await operation()
    } catch (error) {
      console.error('Pomodoro action failed', error)
    }
  }, [])

  const actions = useMemo<PomodoroActions>(
    () => ({
      toggle: () => run(() => window.pomodoro.toggleTimer()),
      reset: () => run(() => window.pomodoro.resetTimer()),
      skip: () => run(() => window.pomodoro.skipPhase()),
      setPhase: (phase) => run(() => window.pomodoro.setPhase(phase)),
      updateSettings: (patch) =>
        run(async () => {
          await window.pomodoro.updateSettings(patch)
        }),
      resetSettings: () =>
        run(async () => {
          await window.pomodoro.resetSettings()
        }),
      minimizeWindow: () => run(() => window.pomodoro.minimizeWindow()),
      closeWindow: () => run(() => window.pomodoro.closeWindow()),
      setMiniMode: (enabled) => run(() => window.pomodoro.setMiniMode(enabled)),
    }),
    [run],
  )

  return { snapshot, actions }
}

import { useCallback, useEffect, useState } from 'react'
import type { UpdateState } from '@shared/updates'

export interface UpdaterController {
  state: UpdateState | null
  checkForUpdates(): Promise<void>
  installUpdate(): Promise<void>
}

/**
 * Mirrors the main-process updater state. Like the timer, the renderer only displays
 * state and sends user commands; the actual check and download happen in main.
 */
export function useUpdater(): UpdaterController {
  const [state, setState] = useState<UpdateState | null>(null)

  useEffect(() => {
    const api = window.pomodoro
    if (!api) return

    let disposed = false
    let receivedPush = false

    const apply = (next: UpdateState) => {
      if (!disposed) setState(next)
    }

    const off = api.onUpdateStateChanged((next) => {
      receivedPush = true
      apply(next)
    })

    void api
      .getUpdateState()
      .then((initial) => {
        // A pushed state is newer than the initial request; never overwrite it with stale data.
        if (!receivedPush) apply(initial)
      })
      .catch((error: unknown) => {
        console.error('Failed to load the update state', error)
      })

    return () => {
      disposed = true
      off()
    }
  }, [])

  const run = useCallback(async (operation: () => Promise<void>) => {
    try {
      await operation()
    } catch (error) {
      console.error('Pomodoro update action failed', error)
    }
  }, [])

  const checkForUpdates = useCallback(() => run(() => window.pomodoro.checkForUpdates()), [run])
  const installUpdate = useCallback(() => run(() => window.pomodoro.installUpdate()), [run])

  return { state, checkForUpdates, installUpdate }
}

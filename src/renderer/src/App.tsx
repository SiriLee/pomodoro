import { useCallback, useEffect, useRef, useState } from 'react'
import { PHASE_NAMES, phaseStatusLabel, timerToggleLabel } from '@shared/labels'
import { phaseDurationMinutes } from '@shared/settings'
import type { TimerPhase } from '@shared/types'
import { ConfirmDialog } from './components/ConfirmDialog'
import { CycleProgress } from './components/CycleProgress'
import { LockIcon, PauseIcon, PlayIcon, ResetIcon, SkipIcon, CheckIcon } from './components/icons'
import { MiniTimer } from './components/MiniTimer'
import { PhaseTabs } from './components/PhaseTabs'
import { SettingsPanel } from './components/SettingsPanel'
import { TimerRing } from './components/TimerRing'
import { TitleBar } from './components/TitleBar'
import { TodayCard } from './components/TodayCard'
import { UpdatePrompt } from './components/UpdatePrompt'
import { usePomodoro } from './hooks/usePomodoro'
import { useUpdater } from './hooks/useUpdater'

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest('input, textarea, select, button, a, [contenteditable="true"]') !== null
  )
}

export default function App() {
  const { snapshot, actions } = usePomodoro()
  const { state: updateState, checkForUpdates, installUpdate } = useUpdater()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pendingPhase, setPendingPhase] = useState<TimerPhase | null>(null)
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)
  const isMini = snapshot?.windowMode === 'mini'
  const readyUpdateVersion = updateState?.status === 'downloaded' ? updateState.version : null

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => {
      setToast(null)
      toastTimer.current = null
    }, 2200)
  }, [])

  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const openSettings = useCallback(() => setSettingsOpen(true), [])
  const closeConfirm = useCallback(() => setPendingPhase(null), [])

  // Overlays belong to the full layout; entering compact mode dismisses them.
  useEffect(() => {
    if (!isMini) return
    setSettingsOpen(false)
    setPendingPhase(null)
    setToast(null)
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current)
      toastTimer.current = null
    }
  }, [isMini])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return

      if (pendingPhase) {
        if (event.key === 'Escape') {
          event.preventDefault()
          closeConfirm()
        }
        return
      }

      if (settingsOpen) {
        if (event.key === 'Escape') {
          event.preventDefault()
          closeSettings()
        }
        return
      }

      if (isMini) {
        if (event.ctrlKey || event.metaKey || event.altKey) return
        if (isTypingTarget(event.target)) return
        if (event.code === 'Space') {
          event.preventDefault()
          void actions.toggle()
        }
        return
      }

      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        openSettings()
        return
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isTypingTarget(event.target)) return

      if (event.code === 'Space') {
        event.preventDefault()
        void actions.toggle()
      } else if (event.key.toLowerCase() === 'r') {
        event.preventDefault()
        void actions.reset()
      } else if (event.key.toLowerCase() === 's') {
        event.preventDefault()
        void actions.skip()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [actions, closeConfirm, closeSettings, isMini, openSettings, pendingPhase, settingsOpen])

  if (!snapshot) {
    return <div className="app app--loading" data-phase="focus" aria-busy="true" />
  }

  const primaryLabel = timerToggleLabel(snapshot.phase, snapshot.status)
  const primaryTitle =
    snapshot.status === 'running'
      ? '暂停 (空格)'
      : snapshot.status === 'paused'
        ? '继续 (空格)'
        : '开始 (空格)'

  const nextMinutes = phaseDurationMinutes(snapshot.settings, snapshot.nextPhase)

  const handleSelectPhase = (phase: TimerPhase) => {
    if (phase === snapshot.phase) return
    if (snapshot.status === 'idle') {
      void actions.setPhase(phase)
    } else {
      setPendingPhase(phase)
    }
  }

  const handleConfirmPhaseSwitch = () => {
    if (!pendingPhase) return
    void actions.setPhase(pendingPhase)
    setPendingPhase(null)
  }

  const handleResetDefaults = () => {
    void actions.resetSettings().then(() => showToast('已恢复默认设置'))
  }

  return (
    <div
      className={`app${isMini ? ' app--mini' : ''}`}
      data-phase={snapshot.phase}
      data-window-mode={snapshot.windowMode}
    >
      {isMini ? (
        <MiniTimer
          phase={snapshot.phase}
          status={snapshot.status}
          remainingMs={snapshot.remainingMs}
          durationMs={snapshot.durationMs}
          onToggle={() => void actions.toggle()}
          onRestore={() => void actions.setMiniMode(false)}
        />
      ) : (
        <>
          <TitleBar
            closeToTray={snapshot.settings.minimizeToTray}
            onOpenSettings={openSettings}
            onEnterMini={() => void actions.setMiniMode(true)}
            onMinimize={() => void actions.minimizeWindow()}
            onClose={() => void actions.closeWindow()}
          />

          <main className="main">
            <PhaseTabs current={snapshot.phase} onSelect={handleSelectPhase} />
            <CycleProgress completed={snapshot.cycleProgress} total={snapshot.longBreakInterval} />

            <TimerRing
              phase={snapshot.phase}
              status={snapshot.status}
              remainingMs={snapshot.remainingMs}
              durationMs={snapshot.durationMs}
            />

            <div className="timer-controls">
              <button
                type="button"
                className="icon-button"
                aria-label="重置本轮"
                title="重置本轮 (R)"
                disabled={snapshot.status === 'idle'}
                onClick={() => void actions.reset()}
              >
                <ResetIcon />
              </button>
              <button
                type="button"
                className="primary-button timer-primary"
                title={primaryTitle}
                onClick={() => void actions.toggle()}
              >
                {snapshot.status === 'running' ? <PauseIcon /> : <PlayIcon />}
                <span>{primaryLabel}</span>
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="跳过本轮"
                title="跳过本轮 (S)"
                onClick={() => void actions.skip()}
              >
                <SkipIcon />
              </button>
            </div>

            <p
              className="next-hint"
              aria-label={`下一次：${PHASE_NAMES[snapshot.nextPhase]}，${nextMinutes} 分钟`}
            >
              <span className="next-hint__key">下一次</span>
              <span className="next-hint__dot" aria-hidden="true" />
              <strong>{PHASE_NAMES[snapshot.nextPhase]}</strong>
              <span className="next-hint__dot" aria-hidden="true" />
              <span>{nextMinutes} 分钟</span>
            </p>

            <TodayCard stats={snapshot.stats} />
            <p className="privacy-note">
              <LockIcon />
              数据仅保存在本机
            </p>
            <p className="sr-only" role="status" aria-live="polite">
              {phaseStatusLabel(snapshot.phase, snapshot.status)}
            </p>
          </main>

          {settingsOpen && (
            <SettingsPanel
              settings={snapshot.settings}
              version={snapshot.appVersion}
              updateState={updateState}
              onChange={(patch) => void actions.updateSettings(patch)}
              onClose={closeSettings}
              onResetDefaults={handleResetDefaults}
              onCheckForUpdates={() => void checkForUpdates()}
              onInstallUpdate={() => void installUpdate()}
            />
          )}

          {pendingPhase && (
            <ConfirmDialog
              currentPhase={snapshot.phase}
              nextPhase={pendingPhase}
              onCancel={closeConfirm}
              onConfirm={handleConfirmPhaseSwitch}
            />
          )}

          {toast && (
            <div className="toast" role="status">
              <CheckIcon />
              <span>{toast}</span>
            </div>
          )}

          {readyUpdateVersion !== null && readyUpdateVersion !== dismissedUpdateVersion && (
            <UpdatePrompt
              version={readyUpdateVersion}
              onInstall={() => void installUpdate()}
              onDismiss={() => setDismissedUpdateVersion(readyUpdateVersion)}
            />
          )}
        </>
      )}
    </div>
  )
}

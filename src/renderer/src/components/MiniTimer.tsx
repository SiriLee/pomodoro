import { describeRemaining, formatRemaining } from '@shared/format'
import { phaseStatusLabel, timerToggleLabel } from '@shared/labels'
import type { TimerPhase, TimerStatus } from '@shared/types'
import { ExpandIcon, PauseIcon, PlayIcon } from './icons'

interface MiniTimerProps {
  phase: TimerPhase
  status: TimerStatus
  remainingMs: number
  durationMs: number
  onToggle: () => void
  onRestore: () => void
}

/** Compact floating layout: current phase, countdown, primary toggle and restore. */
export function MiniTimer({
  phase,
  status,
  remainingMs,
  durationMs,
  onToggle,
  onRestore,
}: MiniTimerProps) {
  const remainingFraction = durationMs > 0 ? Math.min(1, Math.max(0, remainingMs / durationMs)) : 0
  const timeLabel = formatRemaining(remainingMs)
  const toggleLabel = timerToggleLabel(phase, status)

  return (
    <main className="mini" aria-label="缩略计时器">
      <div className="mini__info">
        <span className="mini__status">
          <span className={`status-dot status-dot--${status}`} aria-hidden="true" />
          {phaseStatusLabel(phase, status)}
        </span>
        <span
          className="mini__time"
          role="timer"
          aria-live="off"
          aria-label={describeRemaining(remainingMs)}
        >
          {timeLabel}
        </span>
      </div>

      <div className="mini__actions">
        <button
          type="button"
          className="mini__button mini__button--primary"
          aria-label={toggleLabel}
          title={`${toggleLabel} (空格)`}
          onClick={onToggle}
        >
          {status === 'running' ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button
          type="button"
          className="mini__button"
          aria-label="恢复完整窗口"
          title="恢复完整窗口"
          onClick={onRestore}
        >
          <ExpandIcon />
        </button>
      </div>

      <div className="mini__progress" aria-hidden="true">
        <span style={{ width: `${Math.round(remainingFraction * 100)}%` }} />
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {phaseStatusLabel(phase, status)}
      </span>
    </main>
  )
}

import { describeRemaining, formatRemaining } from '@shared/format'
import { PHASE_ENGLISH_NAMES, phaseStatusLabel } from '@shared/labels'
import type { TimerPhase, TimerStatus } from '@shared/types'

const RADIUS = 122
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

interface TimerRingProps {
  phase: TimerPhase
  status: TimerStatus
  remainingMs: number
  durationMs: number
}

export function TimerRing({ phase, status, remainingMs, durationMs }: TimerRingProps) {
  const remainingFraction = durationMs > 0 ? Math.min(1, Math.max(0, remainingMs / durationMs)) : 0
  const dashOffset = CIRCUMFERENCE * (1 - remainingFraction)
  const timeLabel = formatRemaining(remainingMs)

  return (
    <div className="timer__ring-wrap">
      <div className="timer__glow" aria-hidden="true" />
      <svg className="timer-ring" viewBox="0 0 280 280" aria-hidden="true" focusable="false">
        <circle className="timer-ring__track" cx="140" cy="140" r={RADIUS} />
        <circle
          className="timer-ring__progress"
          cx="140"
          cy="140"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 140 140)"
        />
      </svg>

      <div className="timer-ring__content">
        <span className="timer-ring__eyebrow">{PHASE_ENGLISH_NAMES[phase]}</span>
        <span
          className={`timer-ring__time${timeLabel.length > 5 ? ' timer-ring__time--long' : ''}`}
          role="timer"
          aria-live="off"
          aria-label={describeRemaining(remainingMs)}
        >
          {timeLabel}
        </span>
        <span className="timer-ring__status">
          <span className={`status-dot status-dot--${status}`} aria-hidden="true" />
          {phaseStatusLabel(phase, status)}
        </span>
      </div>
    </div>
  )
}

import { PHASE_NAMES } from '@shared/labels'
import { TIMER_PHASES } from '@shared/types'
import type { TimerPhase } from '@shared/types'

interface PhaseTabsProps {
  current: TimerPhase
  onSelect: (phase: TimerPhase) => void
}

export function PhaseTabs({ current, onSelect }: PhaseTabsProps) {
  return (
    <div className="phase-tabs" role="group" aria-label="计时阶段">
      {TIMER_PHASES.map((phase) => (
        <button
          key={phase}
          type="button"
          className="phase-tab"
          aria-pressed={phase === current}
          onClick={() => onSelect(phase)}
        >
          {PHASE_NAMES[phase]}
        </button>
      ))}
    </div>
  )
}

import type { TimerPhase, TimerStatus } from './types'

export const PHASE_NAMES: Record<TimerPhase, string> = {
  focus: '专注',
  shortBreak: '短休息',
  longBreak: '长休息',
}

export const PHASE_ENGLISH_NAMES: Record<TimerPhase, string> = {
  focus: 'FOCUS',
  shortBreak: 'SHORT BREAK',
  longBreak: 'LONG BREAK',
}

/** Human-readable phase/status text shared by the tray, tooltips and captions. */
export function phaseStatusLabel(phase: TimerPhase, status: TimerStatus): string {
  if (status === 'paused') return '已暂停'
  if (status === 'idle') return `准备${PHASE_NAMES[phase]}`
  if (phase === 'focus') return '专注中'
  if (phase === 'shortBreak') return '短休息中'
  return '长休息中'
}

/** Text for the primary timer button in both the full and compact layouts. */
export function timerToggleLabel(phase: TimerPhase, status: TimerStatus): string {
  if (status === 'running') return '暂停'
  if (status === 'paused') return '继续'
  return phase === 'focus' ? '开始专注' : '开始休息'
}

export function trayStatusLabel(phase: TimerPhase, status: TimerStatus): string {
  if (status === 'running') {
    if (phase === 'focus') return '专注中'
    if (phase === 'shortBreak') return '短休息中'
    return '长休息中'
  }
  if (status === 'paused') return `${PHASE_NAMES[phase]}已暂停`
  return `准备${PHASE_NAMES[phase]}`
}

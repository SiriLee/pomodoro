import { describe, expect, it } from 'vitest'
import { PHASE_NAMES, phaseStatusLabel, trayStatusLabel } from '../../src/shared/labels'
import { buildPhaseCompletionCopy } from '../../src/shared/notification-copy'

describe('phase and status labels', () => {
  it('names each phase in Chinese', () => {
    expect(PHASE_NAMES).toEqual({ focus: '专注', shortBreak: '短休息', longBreak: '长休息' })
  })

  it('describes timer status for captions and the tray', () => {
    expect(phaseStatusLabel('focus', 'idle')).toBe('准备专注')
    expect(phaseStatusLabel('focus', 'running')).toBe('专注中')
    expect(phaseStatusLabel('focus', 'paused')).toBe('已暂停')
    expect(phaseStatusLabel('shortBreak', 'running')).toBe('短休息中')
    expect(phaseStatusLabel('longBreak', 'idle')).toBe('准备长休息')

    expect(trayStatusLabel('focus', 'idle')).toBe('准备专注')
    expect(trayStatusLabel('focus', 'running')).toBe('专注中')
    expect(trayStatusLabel('focus', 'paused')).toBe('专注已暂停')
    expect(trayStatusLabel('shortBreak', 'paused')).toBe('短休息已暂停')
    expect(trayStatusLabel('longBreak', 'running')).toBe('长休息中')
  })
})

describe('completion notification copy', () => {
  const stats = { completedSessions: 2 }

  it('invites a rest after focus when auto-start is off', () => {
    expect(
      buildPhaseCompletionCopy(
        { completedPhase: 'focus', nextPhase: 'shortBreak', autoStarted: false },
        stats,
      ),
    ).toEqual({
      title: '专注完成',
      body: '今天已完成 2 个番茄，休息一下吧。',
    })
  })

  it('mentions auto-start only when the next phase really started', () => {
    expect(
      buildPhaseCompletionCopy(
        { completedPhase: 'focus', nextPhase: 'shortBreak', autoStarted: true },
        stats,
      ).body,
    ).toBe('今天已完成 2 个番茄，短休息已自动开始。')
    expect(
      buildPhaseCompletionCopy(
        { completedPhase: 'focus', nextPhase: 'longBreak', autoStarted: true },
        stats,
      ).body,
    ).toBe('今天已完成 2 个番茄，长休息已自动开始。')
  })

  it('invites a long break after a completed cycle', () => {
    expect(
      buildPhaseCompletionCopy(
        { completedPhase: 'focus', nextPhase: 'longBreak', autoStarted: false },
        stats,
      ),
    ).toEqual({
      title: '专注完成',
      body: '今天已完成 2 个番茄，开始一段长休息吧。',
    })
  })

  it('announces the end of a break with and without auto-start', () => {
    expect(
      buildPhaseCompletionCopy(
        { completedPhase: 'shortBreak', nextPhase: 'focus', autoStarted: false },
        stats,
      ),
    ).toEqual({ title: '休息结束', body: '准备好后，开始下一轮专注吧。' })
    expect(
      buildPhaseCompletionCopy(
        { completedPhase: 'longBreak', nextPhase: 'focus', autoStarted: true },
        stats,
      ),
    ).toEqual({ title: '休息结束', body: '下一轮专注已自动开始。' })
  })
})

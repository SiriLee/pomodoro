import type { DailyStats, TimerCompletionEvent } from './types'

export interface NotificationCopy {
  title: string
  body: string
}

/** Pure copy builder so notification wording can be unit tested outside Electron. */
export function buildPhaseCompletionCopy(
  event: Pick<TimerCompletionEvent, 'completedPhase' | 'nextPhase' | 'autoStarted'>,
  stats: Pick<DailyStats, 'completedSessions'>,
): NotificationCopy {
  if (event.completedPhase === 'focus') {
    const count = stats.completedSessions
    if (event.nextPhase === 'longBreak') {
      return {
        title: '专注完成',
        body: `今天已完成 ${count} 个番茄，${event.autoStarted ? '长休息已自动开始' : '开始一段长休息吧'}。`,
      }
    }
    return {
      title: '专注完成',
      body: `今天已完成 ${count} 个番茄，${event.autoStarted ? '短休息已自动开始' : '休息一下吧'}。`,
    }
  }

  return {
    title: '休息结束',
    body: event.autoStarted ? '下一轮专注已自动开始。' : '准备好后，开始下一轮专注吧。',
  }
}

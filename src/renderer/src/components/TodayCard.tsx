import { formatDateLabel } from '@shared/format'
import type { DailyStats } from '@shared/types'

interface TodayCardProps {
  stats: DailyStats
}

export function TodayCard({ stats }: TodayCardProps) {
  return (
    <section className="today-card" aria-label="今日专注统计">
      <header className="today-card__header">
        <h2 className="today-card__title">今日专注</h2>
        <span className="today-card__date">{formatDateLabel(stats.date)}</span>
      </header>
      <dl className="today-card__metrics">
        <div className="metric">
          <dt>完成番茄</dt>
          <dd>
            <strong>{stats.completedSessions}</strong>
            <span>个</span>
          </dd>
        </div>
        <div className="today-card__divider" aria-hidden="true" />
        <div className="metric">
          <dt>专注时长</dt>
          <dd>
            <strong>{stats.focusMinutes}</strong>
            <span>分钟</span>
          </dd>
        </div>
      </dl>
    </section>
  )
}

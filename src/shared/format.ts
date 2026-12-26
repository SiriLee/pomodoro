import { isDateKey } from './stats'

/** Formats a remaining duration as MM:SS, rounding up so a fresh 25:00 timer starts at 25:00. */
export function formatRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** Spoken-style duration for screen readers, e.g. "剩余 24 分 35 秒". */
export function describeRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  if (minutes === 0) return `剩余 ${seconds} 秒`
  if (seconds === 0) return `剩余 ${minutes} 分`
  return `剩余 ${minutes} 分 ${seconds} 秒`
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const

/** Formats YYYY-MM-DD as "12月26日 周六". */
export function formatDateLabel(dateKey: string): string {
  if (!isDateKey(dateKey)) return ''
  const [yearText = '0', monthText = '1', dayText = '1'] = dateKey.split('-')
  const date = new Date(Number(yearText), Number(monthText) - 1, Number(dayText))
  const weekday = WEEKDAYS[date.getDay()] ?? ''
  return `${Number(monthText)}月${Number(dayText)}日 周${weekday}`
}

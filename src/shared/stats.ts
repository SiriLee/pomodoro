import type { DailyStats } from './types'
import { isRecord } from './settings'

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = DATE_KEY_PATTERN.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function localDateKey(timestamp: number = Date.now()): string {
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createEmptyStats(date: string): DailyStats {
  return { date, completedSessions: 0, focusMinutes: 0 }
}

/** Returns stats for the given date, resetting counters when the local day changes. */
export function statsForDate(stats: DailyStats, date: string): DailyStats {
  return stats.date === date ? stats : createEmptyStats(date)
}

export function normalizeStats(value: unknown, fallbackDate: string): DailyStats {
  if (!isRecord(value) || !isDateKey(value.date)) return createEmptyStats(fallbackDate)

  const completedSessions = normalizeCounter(value.completedSessions)
  const focusMinutes = normalizeCounter(value.focusMinutes)
  return { date: value.date, completedSessions, focusMinutes }
}

function normalizeCounter(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.floor(value)
}

import { describe, expect, it } from 'vitest'
import { describeRemaining, formatDateLabel, formatRemaining } from '../../src/shared/format'
import {
  createEmptyStats,
  isDateKey,
  localDateKey,
  normalizeStats,
  statsForDate,
} from '../../src/shared/stats'

describe('calendar date helpers', () => {
  it('uses the local day for the date key', () => {
    const lateEvening = new Date(2026, 11, 26, 23, 59, 59).getTime()
    const earlyMorning = new Date(2026, 11, 27, 0, 0, 0).getTime()

    expect(localDateKey(lateEvening)).toBe('2026-12-26')
    expect(localDateKey(earlyMorning)).toBe('2026-12-27')
    expect(localDateKey(new Date(2026, 0, 5, 12).getTime())).toBe('2026-01-05')
  })

  it('recognises only real calendar dates in YYYY-MM-DD form', () => {
    expect(isDateKey('2026-12-26')).toBe(true)
    expect(isDateKey('2024-02-29')).toBe(true)
    expect(isDateKey('2026-02-29')).toBe(false)
    expect(isDateKey('2026-13-01')).toBe(false)
    expect(isDateKey('2026-00-10')).toBe(false)
    expect(isDateKey('2026-1-1')).toBe(false)
    expect(isDateKey('')).toBe(false)
    expect(isDateKey(20261226)).toBe(false)
  })
})

describe('daily stats', () => {
  it('creates matching empty stats and resets only when the day changes', () => {
    const stats = createEmptyStats('2026-12-26')
    expect(stats).toEqual({ date: '2026-12-26', completedSessions: 0, focusMinutes: 0 })
    expect(statsForDate(stats, '2026-12-26')).toBe(stats)
    expect(statsForDate(stats, '2026-12-27')).toEqual({
      date: '2026-12-27',
      completedSessions: 0,
      focusMinutes: 0,
    })
  })

  it('normalizes persisted stats and falls back on corrupt shapes', () => {
    expect(normalizeStats(null, '2026-12-26')).toEqual(createEmptyStats('2026-12-26'))
    expect(normalizeStats({ date: 'not-a-date' }, '2026-12-26')).toEqual(
      createEmptyStats('2026-12-26'),
    )
    expect(
      normalizeStats(
        { date: '2026-12-25', completedSessions: -2, focusMinutes: 12.9 },
        '2026-12-26',
      ),
    ).toEqual({ date: '2026-12-25', completedSessions: 0, focusMinutes: 12 })
    expect(
      normalizeStats(
        { date: '2026-12-25', completedSessions: 3.7, focusMinutes: 'ten' },
        '2026-12-26',
      ),
    ).toEqual({ date: '2026-12-25', completedSessions: 3, focusMinutes: 0 })
  })
})

describe('display formatting', () => {
  it('formats remaining time as MM:SS, rounding up to the next second', () => {
    expect(formatRemaining(0)).toBe('00:00')
    expect(formatRemaining(-500)).toBe('00:00')
    expect(formatRemaining(1)).toBe('00:01')
    expect(formatRemaining(999)).toBe('00:01')
    expect(formatRemaining(1000)).toBe('00:01')
    expect(formatRemaining(59_000)).toBe('00:59')
    expect(formatRemaining(59_001)).toBe('01:00')
    expect(formatRemaining(60_000)).toBe('01:00')
    expect(formatRemaining(25 * 60_000)).toBe('25:00')
    expect(formatRemaining(25 * 60_000 - 1)).toBe('25:00')
    expect(formatRemaining(120 * 60_000)).toBe('120:00')
  })

  it('describes remaining time in spoken units', () => {
    expect(describeRemaining(0)).toBe('剩余 0 秒')
    expect(describeRemaining(500)).toBe('剩余 1 秒')
    expect(describeRemaining(60_000)).toBe('剩余 1 分')
    expect(describeRemaining(61_000)).toBe('剩余 1 分 1 秒')
    expect(describeRemaining(25 * 60_000)).toBe('剩余 25 分')
  })

  it('formats date labels in Chinese with the correct weekday', () => {
    expect(formatDateLabel('2026-12-26')).toBe('12月26日 周六')
    expect(formatDateLabel('2024-02-29')).toBe('2月29日 周四')
    expect(formatDateLabel('2026-01-05')).toBe('1月5日 周一')
    expect(formatDateLabel('invalid')).toBe('')
  })
})

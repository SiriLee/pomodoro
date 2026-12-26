import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEYS,
  isRecord,
  patchSettings,
  sanitizeSettings,
} from '../shared/settings'
import { createEmptyStats, localDateKey, normalizeStats, statsForDate } from '../shared/stats'
import type { DailyStats, Settings } from '../shared/types'

interface PersistedData {
  version: 1
  settings: Settings
  stats: DailyStats
}

/**
 * Small JSON-backed store for settings and today's statistics. Writes go through a
 * temporary file and rename so a crash cannot leave a half-written config behind.
 */
export class AppStore {
  private data: PersistedData

  constructor(
    private readonly filePath: string,
    private readonly now: () => number = Date.now,
  ) {
    this.data = this.load()
  }

  getSettings(): Settings {
    return { ...this.data.settings }
  }

  updateSettings(patch: unknown): Settings {
    const next = patchSettings(this.data.settings, patch)
    const changed = SETTINGS_KEYS.some((key) => next[key] !== this.data.settings[key])
    if (changed) {
      this.data.settings = next
      this.save()
    }
    return this.getSettings()
  }

  resetSettings(): Settings {
    this.data.settings = sanitizeSettings(DEFAULT_SETTINGS)
    this.save()
    return this.getSettings()
  }

  getStats(timestamp: number = this.now()): DailyStats {
    const today = localDateKey(timestamp)
    const next = statsForDate(this.data.stats, today)

    if (next !== this.data.stats) {
      this.data.stats = next
      this.save()
    }
    return { ...this.data.stats }
  }

  recordFocusCompletion(minutes: number, timestamp: number = this.now()): DailyStats {
    const today = localDateKey(timestamp)
    const current = statsForDate(this.data.stats, today)
    const safeMinutes =
      typeof minutes === 'number' && Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : 0

    this.data.stats = {
      date: today,
      completedSessions: current.completedSessions + 1,
      focusMinutes: current.focusMinutes + safeMinutes,
    }
    this.save()
    return { ...this.data.stats }
  }

  private load(): PersistedData {
    const today = localDateKey(this.now())
    const fallback: PersistedData = {
      version: 1,
      settings: sanitizeSettings(DEFAULT_SETTINGS),
      stats: createEmptyStats(today),
    }

    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (!isRecord(parsed)) return fallback

      return {
        version: 1,
        settings: sanitizeSettings(parsed.settings),
        stats: normalizeStats(parsed.stats, today),
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') {
        console.warn(`Ignoring unreadable data file at ${this.filePath}`, error)
      }
      return fallback
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const temporaryPath = `${this.filePath}.tmp`
      writeFileSync(temporaryPath, `${JSON.stringify(this.data, null, 2)}\n`, {
        encoding: 'utf8',
        mode: 0o600,
      })
      renameSync(temporaryPath, this.filePath)
    } catch (error) {
      // Keep running with the in-memory state if the disk is unavailable or read-only.
      console.error(`Failed to persist pomodoro data at ${this.filePath}`, error)
    }
  }
}

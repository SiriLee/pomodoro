import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppStore } from '../../src/main/store'
import { DEFAULT_SETTINGS } from '../../src/shared/settings'
import { localDateKey } from '../../src/shared/stats'

const temporaryDirectories: string[] = []

function temporaryStorePath(): string {
  const directory = mkdtempSync(join(tmpdir(), 'pomodoro-store-'))
  temporaryDirectories.push(directory)
  return join(directory, 'pomodoro-data.json')
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
  vi.restoreAllMocks()
})

describe('AppStore', () => {
  it('starts with defaults and empty statistics for the current local day', () => {
    const file = temporaryStorePath()
    const now = new Date(2026, 11, 26, 9, 30).getTime()
    const store = new AppStore(file, () => now)

    expect(store.getSettings()).toEqual(DEFAULT_SETTINGS)
    expect(store.getStats()).toEqual({
      date: '2026-12-26',
      completedSessions: 0,
      focusMinutes: 0,
    })
    expect(existsSync(file)).toBe(false)
  })

  it('sanitizes and persists settings patches across instances', () => {
    const file = temporaryStorePath()
    const now = new Date(2026, 11, 26, 9, 30).getTime()
    const store = new AppStore(file, () => now)

    const updated = store.updateSettings({
      focusMinutes: 40,
      shortBreakMinutes: 999,
      autoStartBreaks: true,
      alwaysOnTop: 1,
      unknownSetting: 'ignored',
    })

    expect(updated).toMatchObject({
      focusMinutes: 40,
      shortBreakMinutes: 60,
      autoStartBreaks: true,
      alwaysOnTop: false,
    })
    expect(updated).not.toHaveProperty('unknownSetting')
    expect(existsSync(file)).toBe(true)
    expect(existsSync(`${file}.tmp`)).toBe(false)

    const raw = JSON.parse(readFileSync(file, 'utf8')) as {
      version: number
      settings: Record<string, unknown>
    }
    expect(raw.version).toBe(1)
    expect(raw.settings.focusMinutes).toBe(40)

    const reopened = new AppStore(file, () => now)
    expect(reopened.getSettings()).toEqual(updated)
  })

  it('ignores malformed patches without changing or persisting them', () => {
    const file = temporaryStorePath()
    const now = new Date(2026, 11, 26, 9, 30).getTime()
    const store = new AppStore(file, () => now)
    const before = store.getSettings()

    store.updateSettings({ focusMinutes: '30', autoStartFocus: 'yes' })
    expect(store.getSettings()).toEqual(before)
    store.updateSettings(null)
    store.updateSettings(['focusMinutes'])
    expect(store.getSettings()).toEqual(before)
    expect(existsSync(file)).toBe(false)
  })

  it('restores default settings while keeping today’s statistics', () => {
    const file = temporaryStorePath()
    const now = new Date(2026, 11, 26, 9, 30).getTime()
    const store = new AppStore(file, () => now)

    store.updateSettings({ focusMinutes: 50, soundEnabled: false, autoStartFocus: true })
    store.recordFocusCompletion(50)
    const reset = store.resetSettings()

    expect(reset).toEqual(DEFAULT_SETTINGS)
    expect(store.getStats()).toEqual({
      date: '2026-12-26',
      completedSessions: 1,
      focusMinutes: 50,
    })
    expect(new AppStore(file, () => now).getSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('records focus completions and resets statistics when the local day changes', () => {
    const file = temporaryStorePath()
    let now = new Date(2026, 11, 26, 23, 59).getTime()
    const store = new AppStore(file, () => now)

    expect(store.recordFocusCompletion(25)).toEqual({
      date: '2026-12-26',
      completedSessions: 1,
      focusMinutes: 25,
    })
    expect(store.recordFocusCompletion(24.6)).toEqual({
      date: '2026-12-26',
      completedSessions: 2,
      focusMinutes: 50,
    })

    now = new Date(2026, 11, 27, 0, 1).getTime()
    expect(store.getStats()).toEqual({
      date: '2026-12-27',
      completedSessions: 0,
      focusMinutes: 0,
    })
    expect(store.recordFocusCompletion(30)).toEqual({
      date: '2026-12-27',
      completedSessions: 1,
      focusMinutes: 30,
    })

    const reopened = new AppStore(file, () => now)
    expect(reopened.getStats()).toEqual({
      date: '2026-12-27',
      completedSessions: 1,
      focusMinutes: 30,
    })
  })

  it('falls back gracefully when the data file is corrupt', () => {
    const file = temporaryStorePath()
    const now = new Date(2026, 11, 26, 9, 30).getTime()
    writeFileSync(file, '{ definitely not json', 'utf8')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    const store = new AppStore(file, () => now)

    expect(store.getSettings()).toEqual(DEFAULT_SETTINGS)
    expect(store.getStats()).toEqual({
      date: '2026-12-26',
      completedSessions: 0,
      focusMinutes: 0,
    })
    expect(warn).toHaveBeenCalled()
  })

  it('salvages valid fields from older or partially invalid data', () => {
    const file = temporaryStorePath()
    const now = new Date(2026, 11, 25, 9, 30).getTime()
    writeFileSync(
      file,
      JSON.stringify({
        version: 99,
        settings: {
          focusMinutes: 50,
          autoStartBreaks: 'yes',
          unknownSetting: true,
        },
        stats: {
          date: '2026-12-25',
          completedSessions: -3,
          focusMinutes: 12.9,
        },
      }),
      'utf8',
    )

    const store = new AppStore(file, () => now)
    const settings = store.getSettings()

    expect(settings.focusMinutes).toBe(50)
    expect(settings.autoStartBreaks).toBe(false)
    expect(settings).not.toHaveProperty('unknownSetting')
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, focusMinutes: 50 })
    expect(store.getStats()).toEqual({
      date: '2026-12-25',
      completedSessions: 0,
      focusMinutes: 12,
    })
  })

  it('keeps running with in-memory state if persistence fails', () => {
    const directory = mkdtempSync(join(tmpdir(), 'pomodoro-store-'))
    temporaryDirectories.push(directory)
    // A directory in place of the file makes every write fail.
    const file = join(directory, 'blocked')
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mkdirSync(file)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    // The initial read fails with EISDIR, but construction must still succeed.
    const store = new AppStore(file, () => new Date(2026, 11, 26, 9, 30).getTime())
    const updated = store.updateSettings({ focusMinutes: 35 })

    expect(updated.focusMinutes).toBe(35)
    expect(store.recordFocusCompletion(35).completedSessions).toBe(1)
    expect(warn).toHaveBeenCalled()
    expect(error).toHaveBeenCalled()
    expect(localDateKey(new Date(2026, 11, 26).getTime())).toBe('2026-12-26')
  })
})

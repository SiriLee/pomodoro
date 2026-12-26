import { describe, expect, it } from 'vitest'
import {
  BOOLEAN_SETTING_KEYS,
  DEFAULT_SETTINGS,
  NUMERIC_SETTING_KEYS,
  SETTINGS_KEYS,
  SETTINGS_LIMITS,
  patchSettings,
  phaseDurationMinutes,
  phaseDurationMs,
  sanitizeSettings,
} from '../../src/shared/settings'
import type { Settings } from '../../src/shared/types'

describe('default settings', () => {
  it('matches the agreed 25 + 5 defaults with every auto-start option off', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakInterval: 4,
      autoStartBreaks: false,
      autoStartFocus: false,
      soundEnabled: true,
      notificationsEnabled: true,
      minimizeToTray: true,
      alwaysOnTop: false,
      launchAtLogin: false,
    })
  })

  it('lists every setting exactly once for persistence and patch filtering', () => {
    expect([...SETTINGS_KEYS].sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort())
    expect([...NUMERIC_SETTING_KEYS, ...BOOLEAN_SETTING_KEYS].sort()).toEqual(
      [...SETTINGS_KEYS].sort(),
    )
  })
})

describe('sanitizeSettings', () => {
  it('fills missing fields with defaults and ignores unknown fields', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings('not-an-object')).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings({ focusMinutes: 30, unknownSetting: 'ignored' })).toEqual({
      ...DEFAULT_SETTINGS,
      focusMinutes: 30,
    })
  })

  it('rejects wrong types in favour of the fallback', () => {
    const fallback: Settings = {
      ...DEFAULT_SETTINGS,
      focusMinutes: 42,
      autoStartBreaks: true,
    }
    const result = sanitizeSettings(
      {
        focusMinutes: '30',
        shortBreakMinutes: Number.NaN,
        longBreakMinutes: Number.POSITIVE_INFINITY,
        longBreakInterval: null,
        autoStartBreaks: 'yes',
        autoStartFocus: 1,
        soundEnabled: 0,
        launchAtLogin: {},
      },
      fallback,
    )

    expect(result.focusMinutes).toBe(42)
    expect(result.autoStartBreaks).toBe(true)
    expect(result.shortBreakMinutes).toBe(DEFAULT_SETTINGS.shortBreakMinutes)
    expect(result.longBreakMinutes).toBe(DEFAULT_SETTINGS.longBreakMinutes)
    expect(result.longBreakInterval).toBe(DEFAULT_SETTINGS.longBreakInterval)
    expect(result.autoStartFocus).toBe(DEFAULT_SETTINGS.autoStartFocus)
    expect(result.soundEnabled).toBe(DEFAULT_SETTINGS.soundEnabled)
    expect(result.launchAtLogin).toBe(DEFAULT_SETTINGS.launchAtLogin)
  })

  it('clamps and rounds numeric values into their ranges', () => {
    expect(
      sanitizeSettings({
        focusMinutes: 0,
        shortBreakMinutes: 999,
        longBreakMinutes: -4,
        longBreakInterval: 100,
      }),
    ).toMatchObject({
      focusMinutes: SETTINGS_LIMITS.focusMinutes.min,
      shortBreakMinutes: SETTINGS_LIMITS.shortBreakMinutes.max,
      longBreakMinutes: SETTINGS_LIMITS.longBreakMinutes.min,
      longBreakInterval: SETTINGS_LIMITS.longBreakInterval.max,
    })

    expect(
      sanitizeSettings({
        focusMinutes: 24.6,
        shortBreakMinutes: 5.2,
        longBreakMinutes: 15.5,
        longBreakInterval: 2.5,
      }),
    ).toMatchObject({
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 16,
      longBreakInterval: 3,
    })
  })

  it('keeps valid boundaries and boolean values', () => {
    const result = sanitizeSettings({
      focusMinutes: 120,
      shortBreakMinutes: 1,
      longBreakMinutes: 120,
      longBreakInterval: 2,
      autoStartBreaks: true,
      autoStartFocus: false,
      soundEnabled: false,
      notificationsEnabled: false,
      minimizeToTray: false,
      alwaysOnTop: true,
      launchAtLogin: true,
    })

    expect(result).toEqual({
      focusMinutes: 120,
      shortBreakMinutes: 1,
      longBreakMinutes: 120,
      longBreakInterval: 2,
      autoStartBreaks: true,
      autoStartFocus: false,
      soundEnabled: false,
      notificationsEnabled: false,
      minimizeToTray: false,
      alwaysOnTop: true,
      launchAtLogin: true,
    })
  })
})

describe('patchSettings', () => {
  it('applies valid partial updates without mutating the current settings', () => {
    const current = sanitizeSettings(DEFAULT_SETTINGS)
    const next = patchSettings(current, {
      focusMinutes: 30,
      autoStartBreaks: true,
      unknownSetting: 5,
    })

    expect(next).toMatchObject({ focusMinutes: 30, autoStartBreaks: true })
    expect(next.shortBreakMinutes).toBe(5)
    expect(current.focusMinutes).toBe(25)
    expect(current.autoStartBreaks).toBe(false)
    expect('unknownSetting' in next).toBe(false)
  })

  it('keeps current values for malformed fields and ignores non-object patches', () => {
    const current = sanitizeSettings({ ...DEFAULT_SETTINGS, autoStartFocus: true })

    expect(patchSettings(current, { focusMinutes: '30', autoStartFocus: 'no' })).toEqual(current)
    expect(patchSettings(current, null)).toEqual(current)
    expect(patchSettings(current, ['focusMinutes'])).toEqual(current)
  })

  it('clamps valid numeric patches', () => {
    const current = sanitizeSettings(DEFAULT_SETTINGS)
    expect(patchSettings(current, { focusMinutes: 1000, longBreakInterval: 1 })).toMatchObject({
      focusMinutes: 120,
      longBreakInterval: 2,
    })
  })
})

describe('phase durations', () => {
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
  }

  it('maps every phase to its configured duration', () => {
    expect(phaseDurationMinutes(settings, 'focus')).toBe(25)
    expect(phaseDurationMinutes(settings, 'shortBreak')).toBe(5)
    expect(phaseDurationMinutes(settings, 'longBreak')).toBe(15)
    expect(phaseDurationMs(settings, 'focus')).toBe(25 * 60_000)
    expect(phaseDurationMs(settings, 'shortBreak')).toBe(5 * 60_000)
    expect(phaseDurationMs(settings, 'longBreak')).toBe(15 * 60_000)
  })
})

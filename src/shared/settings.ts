import type { Settings, TimerPhase } from './types'

export const SETTINGS_LIMITS = {
  focusMinutes: { min: 1, max: 120 },
  shortBreakMinutes: { min: 1, max: 60 },
  longBreakMinutes: { min: 1, max: 120 },
  longBreakInterval: { min: 2, max: 12 },
} as const

export type NumericSettingKey = keyof typeof SETTINGS_LIMITS

export const NUMERIC_SETTING_KEYS = [
  'focusMinutes',
  'shortBreakMinutes',
  'longBreakMinutes',
  'longBreakInterval',
] as const satisfies readonly NumericSettingKey[]

export const BOOLEAN_SETTING_KEYS = [
  'autoStartBreaks',
  'autoStartFocus',
  'soundEnabled',
  'notificationsEnabled',
  'minimizeToTray',
  'alwaysOnTop',
  'launchAtLogin',
] as const satisfies readonly (keyof Settings)[]

export const SETTINGS_KEYS = [...NUMERIC_SETTING_KEYS, ...BOOLEAN_SETTING_KEYS] as const

export const DEFAULT_SETTINGS = Object.freeze({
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
} satisfies Settings)

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/**
 * Coerces untrusted input into a complete, valid settings object. Invalid fields
 * fall back to the supplied values instead of leaking NaN, fractions or wrong types.
 */
export function sanitizeSettings(
  input: unknown,
  fallback: Readonly<Settings> = DEFAULT_SETTINGS,
): Settings {
  const source = isRecord(input) ? input : {}
  const limits = SETTINGS_LIMITS

  return {
    focusMinutes: normalizeNumber(
      source.focusMinutes,
      fallback.focusMinutes,
      limits.focusMinutes.min,
      limits.focusMinutes.max,
    ),
    shortBreakMinutes: normalizeNumber(
      source.shortBreakMinutes,
      fallback.shortBreakMinutes,
      limits.shortBreakMinutes.min,
      limits.shortBreakMinutes.max,
    ),
    longBreakMinutes: normalizeNumber(
      source.longBreakMinutes,
      fallback.longBreakMinutes,
      limits.longBreakMinutes.min,
      limits.longBreakMinutes.max,
    ),
    longBreakInterval: normalizeNumber(
      source.longBreakInterval,
      fallback.longBreakInterval,
      limits.longBreakInterval.min,
      limits.longBreakInterval.max,
    ),
    autoStartBreaks: normalizeBoolean(source.autoStartBreaks, fallback.autoStartBreaks),
    autoStartFocus: normalizeBoolean(source.autoStartFocus, fallback.autoStartFocus),
    soundEnabled: normalizeBoolean(source.soundEnabled, fallback.soundEnabled),
    notificationsEnabled: normalizeBoolean(
      source.notificationsEnabled,
      fallback.notificationsEnabled,
    ),
    minimizeToTray: normalizeBoolean(source.minimizeToTray, fallback.minimizeToTray),
    alwaysOnTop: normalizeBoolean(source.alwaysOnTop, fallback.alwaysOnTop),
    launchAtLogin: normalizeBoolean(source.launchAtLogin, fallback.launchAtLogin),
  }
}

/**
 * Applies a partial settings patch, ignoring unknown keys and falling back to the
 * current value for malformed fields.
 */
export function patchSettings(current: Settings, patch: unknown): Settings {
  if (!isRecord(patch)) return { ...current }

  const candidate: Record<string, unknown> = { ...current }
  for (const key of SETTINGS_KEYS) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) {
      candidate[key] = patch[key]
    }
  }
  return sanitizeSettings(candidate, current)
}

export function phaseDurationMs(settings: Readonly<Settings>, phase: TimerPhase): number {
  if (phase === 'focus') return settings.focusMinutes * 60_000
  if (phase === 'shortBreak') return settings.shortBreakMinutes * 60_000
  return settings.longBreakMinutes * 60_000
}

export function phaseDurationMinutes(settings: Readonly<Settings>, phase: TimerPhase): number {
  if (phase === 'focus') return settings.focusMinutes
  if (phase === 'shortBreak') return settings.shortBreakMinutes
  return settings.longBreakMinutes
}

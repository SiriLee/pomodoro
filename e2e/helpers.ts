import { _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export interface RunningApp {
  app: ElectronApplication
  page: Page
  userDataDir: string
}

const appRoot = resolve(process.cwd())
const sharedCacheRoot = join(tmpdir(), 'pomodoro-e2e-cache')
const sharedConfigRoot = join(tmpdir(), 'pomodoro-e2e-config')

export function createUserDataDir(): string {
  return mkdtempSync(join(tmpdir(), 'pomodoro-e2e-'))
}

export function electronEnvironment(userDataDir: string): Record<string, string> {
  const environment: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) environment[key] = value
  }

  environment.POMODORO_USER_DATA_DIR = userDataDir
  environment.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true'
  environment.XDG_CACHE_HOME = sharedCacheRoot
  environment.XDG_CONFIG_HOME = sharedConfigRoot
  return environment
}

export async function launchApp(userDataDir: string): Promise<RunningApp> {
  const app = await electron.launch({
    args: [appRoot, '--no-sandbox', '--disable-gpu'],
    env: electronEnvironment(userDataDir),
    timeout: 30_000,
  })

  const page = await app.firstWindow()
  page.on('pageerror', (error) => {
    console.error('[renderer pageerror]', error.message)
  })
  await page.getByRole('timer').waitFor({ state: 'visible', timeout: 20_000 })

  return { app, page, userDataDir }
}

export async function closeApp(app: ElectronApplication | null): Promise<void> {
  if (!app) return
  try {
    await app.close()
  } catch (error) {
    console.warn('Failed to close Electron cleanly', error)
  }
}

export function removeUserDataDir(directory: string): void {
  rmSync(directory, { recursive: true, force: true })
}

export function dataFilePath(userDataDir: string): string {
  return join(userDataDir, 'pomodoro-data.json')
}

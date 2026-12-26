import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import {
  closeApp,
  createUserDataDir,
  dataFilePath,
  electronEnvironment,
  launchApp,
  removeUserDataDir,
} from './helpers'
import type { ElectronApplication } from '@playwright/test'
import type { Locator } from '@playwright/test'

interface PersistedData {
  version: number
  settings: {
    focusMinutes: number
    shortBreakMinutes: number
    autoStartBreaks: boolean
    autoStartFocus: boolean
    soundEnabled: boolean
    notificationsEnabled: boolean
    alwaysOnTop: boolean
  }
  stats: {
    date: string
    completedSessions: number
    focusMinutes: number
  }
}

function readPersistedData(userDataDir: string): PersistedData {
  return JSON.parse(readFileSync(dataFilePath(userDataDir), 'utf8')) as PersistedData
}

async function openSettings(page: Awaited<ReturnType<typeof launchApp>>['page']) {
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '设置' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function clickSwitch(dialog: Locator, title: string): Promise<void> {
  // The native checkbox is visually hidden; users click the label/switch track.
  await dialog.locator('.toggle-row', { hasText: title }).locator('.switch').click()
}

test('timer controls, phase switching and keyboard shortcuts work end to end', async () => {
  const userDataDir = createUserDataDir()
  let app: ElectronApplication | null = null

  try {
    const running = await launchApp(userDataDir)
    app = running.app
    const { page } = running
    const time = page.locator('.timer-ring__time')

    await expect(page.getByRole('button', { name: '开始专注' })).toBeVisible()
    await expect(time).toHaveText('25:00')
    await expect(page.getByRole('button', { name: '专注', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByRole('button', { name: '重置本轮' })).toBeDisabled()
    await expect(page.locator('.next-hint')).toHaveAttribute('aria-label', '下一次：短休息，5 分钟')
    await expect(page.locator('.today-card .metric strong')).toHaveText(['0', '0'])

    await page.getByRole('button', { name: '开始专注' }).click()
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
    await expect(time).not.toHaveText('25:00', { timeout: 4_000 })

    await page.getByRole('button', { name: '暂停' }).click()
    await expect(page.getByRole('button', { name: '继续' })).toBeVisible()
    const pausedTime = (await time.textContent()) ?? ''
    expect(pausedTime).not.toBe('25:00')
    await page.waitForTimeout(1_300)
    await expect(time).toHaveText(pausedTime)

    await page.getByRole('button', { name: '重置本轮' }).click()
    await expect(time).toHaveText('25:00')
    await expect(page.getByRole('button', { name: '开始专注' })).toBeVisible()
    await expect(page.getByRole('button', { name: '重置本轮' })).toBeDisabled()

    await page.getByRole('button', { name: '跳过本轮' }).click()
    await expect(page.getByRole('button', { name: '短休息', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(time).toHaveText('05:00')
    await expect(page.locator('.app')).toHaveAttribute('data-phase', 'shortBreak')
    await expect(page.locator('.today-card .metric strong')).toHaveText(['0', '0'])

    await page.getByRole('button', { name: '长休息', exact: true }).click()
    await expect(time).toHaveText('15:00')
    await page.getByRole('button', { name: '开始休息' }).click()
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()

    await page.getByRole('button', { name: '专注', exact: true }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toBeVisible()
    await expect(confirm).toContainText('切换到专注？')
    await page.getByRole('button', { name: '取消' }).click()
    await expect(confirm).toBeHidden()
    await expect(page.locator('.app')).toHaveAttribute('data-phase', 'longBreak')

    await page.getByRole('button', { name: '专注', exact: true }).click()
    await page.getByRole('button', { name: '切换阶段' }).click()
    await expect(page.locator('.app')).toHaveAttribute('data-phase', 'focus')
    await expect(time).toHaveText('25:00')
    await expect(page.getByRole('button', { name: '开始专注' })).toBeVisible()

    // From a non-interactive target, the document-level shortcuts are active.
    await page.locator('.privacy-note').click()
    await page.keyboard.press('Space')
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
    await page.keyboard.press('r')
    await expect(time).toHaveText('25:00')
    await expect(page.getByRole('button', { name: '开始专注' })).toBeVisible()
    await page.keyboard.press('s')
    await expect(page.getByRole('button', { name: '短休息', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  } finally {
    await closeApp(app)
    removeUserDataDir(userDataDir)
  }
})

test('settings persist across restarts and can be reset to defaults', async () => {
  const userDataDir = createUserDataDir()
  let app: ElectronApplication | null = null

  try {
    const firstRun = await launchApp(userDataDir)
    app = firstRun.app
    let page = firstRun.page
    const dialog = await openSettings(page)

    const focusInput = dialog.getByRole('textbox', { name: '专注时长（分钟）' })
    const shortInput = dialog.getByRole('textbox', { name: '短休息时长（分钟）' })
    const autoBreak = dialog.getByRole('switch', { name: /专注结束后自动开始休息/ })
    const autoFocus = dialog.getByRole('switch', { name: /休息结束后自动开始专注/ })
    const alwaysOnTop = dialog.getByRole('switch', { name: /窗口置顶/ })

    await expect(focusInput).toHaveValue('25')
    await expect(shortInput).toHaveValue('5')
    await expect(autoBreak).not.toBeChecked()
    await expect(autoFocus).not.toBeChecked()
    await expect(alwaysOnTop).not.toBeChecked()

    // Out-of-range input is clamped on blur.
    await focusInput.fill('999')
    await focusInput.press('Enter')
    await expect(focusInput).toHaveValue('120')

    await focusInput.fill('30')
    await expect(focusInput).toHaveValue('30')
    await clickSwitch(dialog, '专注结束后自动开始休息')
    await expect(autoBreak).toBeChecked()
    await expect(autoFocus).not.toBeChecked()
    await clickSwitch(dialog, '窗口置顶')
    await expect(alwaysOnTop).toBeChecked()

    await dialog.getByRole('button', { name: '完成' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('.timer-ring__time')).toHaveText('30:00')
    await expect(page.locator('.next-hint')).toHaveAttribute('aria-label', '下一次：短休息，5 分钟')

    await expect
      .poll(() => readPersistedData(userDataDir).settings.focusMinutes, { timeout: 5_000 })
      .toBe(30)
    const persisted = readPersistedData(userDataDir)
    expect(persisted.settings.shortBreakMinutes).toBe(5)
    expect(persisted.settings.autoStartBreaks).toBe(true)
    expect(persisted.settings.autoStartFocus).toBe(false)
    expect(persisted.settings.alwaysOnTop).toBe(true)

    await closeApp(app)
    app = null

    const secondRun = await launchApp(userDataDir)
    app = secondRun.app
    page = secondRun.page
    await expect(page.locator('.timer-ring__time')).toHaveText('30:00')

    const secondDialog = await openSettings(page)
    await expect(secondDialog.getByRole('textbox', { name: '专注时长（分钟）' })).toHaveValue('30')
    await expect(secondDialog.getByRole('switch', { name: /专注结束后自动开始休息/ })).toBeChecked()
    await expect(
      secondDialog.getByRole('switch', { name: /休息结束后自动开始专注/ }),
    ).not.toBeChecked()
    await expect(secondDialog.getByRole('switch', { name: /窗口置顶/ })).toBeChecked()

    await secondDialog.getByRole('button', { name: '恢复默认' }).click()
    await expect(page.getByText('已恢复默认设置')).toBeVisible()
    await expect(secondDialog.getByRole('textbox', { name: '专注时长（分钟）' })).toHaveValue('25')
    await expect(
      secondDialog.getByRole('switch', { name: /专注结束后自动开始休息/ }),
    ).not.toBeChecked()
    await expect(secondDialog.getByRole('switch', { name: /窗口置顶/ })).not.toBeChecked()

    await secondDialog.getByRole('button', { name: '完成' }).click()
    await expect(page.locator('.timer-ring__time')).toHaveText('25:00')
    await expect(page.locator('.next-hint')).toHaveAttribute('aria-label', '下一次：短休息，5 分钟')
    await expect
      .poll(() => readPersistedData(userDataDir).settings.focusMinutes, { timeout: 5_000 })
      .toBe(25)
  } finally {
    await closeApp(app)
    removeUserDataDir(userDataDir)
  }
})

test('closing hides to the tray, keeps timing, and a second launch restores the window', async () => {
  const userDataDir = createUserDataDir()
  let app: ElectronApplication | null = null

  try {
    const running = await launchApp(userDataDir)
    app = running.app
    const { page } = running
    const time = page.locator('.timer-ring__time')

    await page.getByRole('button', { name: '开始专注' }).click()
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
    await expect(time).not.toHaveText('25:00', { timeout: 4_000 })

    // Avoid depending on a notification service while still exercising the tray path.
    const dialog = await openSettings(page)
    await clickSwitch(dialog, '桌面通知')
    await dialog.getByRole('button', { name: '完成' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('button', { name: '关闭窗口' }).click()
    await expect
      .poll(() =>
        app?.evaluate(({ BrowserWindow }) => {
          const window = BrowserWindow.getAllWindows()[0]
          return window ? window.isVisible() : null
        }),
      )
      .toBe(false)

    // The process, tray and timer stay alive while the window is hidden.
    const timeWhileHidden = await app.evaluate(async ({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]
      return window ? window.getTitle() : ''
    })
    expect(timeWhileHidden).toContain('专注中')

    const executable = await app.evaluate(() => process.execPath)
    const secondInstance = spawn(executable, [process.cwd(), '--no-sandbox', '--disable-gpu'], {
      env: electronEnvironment(userDataDir),
      stdio: 'ignore',
    })
    const secondExitCode = await new Promise<number | null>((resolve) => {
      secondInstance.once('exit', (code) => resolve(code))
    })
    expect(secondExitCode).toBe(0)

    await expect
      .poll(() =>
        app?.evaluate(({ BrowserWindow }) => {
          const window = BrowserWindow.getAllWindows()[0]
          return window ? window.isVisible() : null
        }),
      )
      .toBe(true)
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
    await expect(time).not.toHaveText('25:00')
  } finally {
    await closeApp(app)
    removeUserDataDir(userDataDir)
  }
})

test('compact mode shrinks and pins the window, keeps controls usable and restores the full window', async () => {
  const userDataDir = createUserDataDir()
  let app: ElectronApplication | null = null

  try {
    const running = await launchApp(userDataDir)
    app = running.app
    const { page } = running
    const time = page.getByRole('timer')
    const windowState = () =>
      app!.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0]
        return window
          ? {
              bounds: window.getBounds(),
              alwaysOnTop: window.isAlwaysOnTop(),
              resizable: window.isResizable(),
            }
          : null
      })

    const initial = await windowState()
    expect(initial?.bounds.width).toBe(420)
    expect(initial?.bounds.height).toBe(660)
    expect(initial?.alwaysOnTop).toBe(false)
    await expect(time).toHaveText('25:00')

    await page.getByRole('button', { name: '缩略显示' }).click()
    await expect(page.getByRole('button', { name: '恢复完整窗口' })).toBeVisible()
    await expect(page.getByRole('button', { name: '缩略显示' })).toHaveCount(0)
    await expect.poll(async () => (await windowState())?.bounds.width).toBe(240)
    await expect.poll(async () => (await windowState())?.bounds.height).toBe(64)
    expect((await windowState())?.alwaysOnTop).toBe(true)
    expect((await windowState())?.resizable).toBe(false)
    await expect(time).toHaveText('25:00')
    await expect(page.getByRole('button', { name: '设置', exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: '开始专注' }).click()
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
    await expect(time).not.toHaveText('25:00', { timeout: 4_000 })
    await page.getByRole('button', { name: '暂停' }).click()
    await expect(page.getByRole('button', { name: '继续' })).toBeVisible()
    const pausedTime = (await time.textContent()) ?? ''
    await page.waitForTimeout(1_300)
    await expect(time).toHaveText(pausedTime)

    await page.getByRole('button', { name: '恢复完整窗口' }).click()
    await expect(page.getByRole('button', { name: '设置', exact: true })).toBeVisible()
    await expect(page.locator('.timer-ring__time')).toHaveText(pausedTime)
    await expect.poll(async () => (await windowState())?.bounds).toEqual(initial?.bounds)
    expect((await windowState())?.alwaysOnTop).toBe(false)
    expect((await windowState())?.resizable).toBe(false)
  } finally {
    await closeApp(app)
    removeUserDataDir(userDataDir)
  }
})

test('a completed focus session updates statistics and auto-starts the break', async () => {
  test.setTimeout(120_000)
  const userDataDir = createUserDataDir()
  let app: ElectronApplication | null = null

  try {
    const running = await launchApp(userDataDir)
    app = running.app
    const { page } = running
    const dialog = await openSettings(page)

    await dialog.getByRole('textbox', { name: '专注时长（分钟）' }).fill('1')
    await clickSwitch(dialog, '专注结束后自动开始休息')
    await expect(dialog.getByRole('switch', { name: /专注结束后自动开始休息/ })).toBeChecked()
    // Avoid depending on a notification daemon or audio device in headless CI.
    await clickSwitch(dialog, '提示音')
    await clickSwitch(dialog, '桌面通知')
    await dialog.getByRole('button', { name: '完成' }).click()

    await expect(page.locator('.timer-ring__time')).toHaveText('01:00')
    await page.getByRole('button', { name: '开始专注' }).click()
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()

    // Real wall-clock completion, not a test-only clock shortcut.
    await expect(page.getByRole('button', { name: '短休息', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
      { timeout: 80_000 },
    )
    await expect(page.getByRole('button', { name: '暂停' })).toBeVisible()
    await expect(page.locator('.app')).toHaveAttribute('data-phase', 'shortBreak')
    await expect(page.locator('.today-card .metric strong')).toHaveText(['1', '1'])
    await expect(page.locator('.next-hint')).toHaveAttribute('aria-label', '下一次：专注，1 分钟')

    await expect
      .poll(() => readPersistedData(userDataDir).stats.completedSessions, { timeout: 5_000 })
      .toBe(1)
    const persisted = readPersistedData(userDataDir)
    expect(persisted.stats.focusMinutes).toBe(1)
    expect(persisted.settings.autoStartBreaks).toBe(true)
  } finally {
    await closeApp(app)
    removeUserDataDir(userDataDir)
  }
})

test('settings explain that in-app updates are unavailable in development builds', async () => {
  const userDataDir = createUserDataDir()
  let app: ElectronApplication | null = null

  try {
    const running = await launchApp(userDataDir)
    app = running.app
    const dialog = await openSettings(running.page)

    await expect(dialog.getByRole('heading', { name: '应用更新' })).toBeVisible()
    await expect(dialog.getByText('开发环境不检查更新')).toBeVisible()
    await expect(dialog.getByRole('button', { name: '检查更新' })).toHaveCount(0)
  } finally {
    await closeApp(app)
    removeUserDataDir(userDataDir)
  }
})

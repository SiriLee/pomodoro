// Captures documentation screenshots from the real Electron app. On Linux/WSL run under
// Xvfb so the forced 2x scale factor still has enough virtual screen for the full window:
//   xvfb-run -a -s "-screen 0 1280x1600x24" dbus-run-session -- node scripts/capture-screenshots.mjs
import { _electron as electron } from '@playwright/test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const outputDirectory = join(root, 'docs', 'screenshots')
const profileDirectory = await mkdtemp(join(tmpdir(), 'pomodoro-screenshots-'))
const cacheDirectory = await mkdtemp(join(tmpdir(), 'pomodoro-screenshots-cache-'))

await mkdir(outputDirectory, { recursive: true })

const app = await electron.launch({
  args: [root, '--no-sandbox', '--disable-gpu', '--force-device-scale-factor=2'],
  env: {
    ...process.env,
    POMODORO_USER_DATA_DIR: profileDirectory,
    XDG_CACHE_HOME: cacheDirectory,
    XDG_CONFIG_HOME: join(cacheDirectory, 'config'),
  },
})

const page = await app.firstWindow()
await page.getByRole('timer').waitFor()
await page.waitForTimeout(700)

const viewport = await page.evaluate(() => ({
  width: globalThis.innerWidth,
  height: globalThis.innerHeight,
}))
if (viewport.width !== 420 || viewport.height !== 660) {
  throw new Error(
    `Unexpected viewport ${viewport.width}x${viewport.height}; screenshots need a 420x660 DIP window.`,
  )
}

async function shot(name) {
  await page.screenshot({ path: join(outputDirectory, name) })
  console.log(`Captured docs/screenshots/${name}`)
}

async function openSettings() {
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '设置' })
  await dialog.waitFor()
  await page.waitForTimeout(350)
  return dialog
}

async function setField(dialog, name, value) {
  const input = dialog.getByRole('textbox', { name })
  await input.fill(value)
  await page.getByRole('button', { name: '完成' }).click()
  await dialog.waitFor({ state: 'hidden' })
}

await shot('main.png')

// A one-minute focus gives the progress ring meaningful progress for the screenshot.
const focusDialog = await openSettings()
await setField(focusDialog, '专注时长（分钟）', '1')
await page.getByRole('button', { name: '开始专注' }).click()
await page.waitForTimeout(20_000)
await shot('running.png')
await page.getByRole('button', { name: '暂停' }).click()

// Short break uses the same calm teal theme.
const breakDialog = await openSettings()
await breakDialog.getByRole('textbox', { name: '专注时长（分钟）' }).fill('25')
await breakDialog.getByRole('textbox', { name: '短休息时长（分钟）' }).fill('1')
await breakDialog.getByRole('button', { name: '完成' }).click()
await breakDialog.waitFor({ state: 'hidden' })
await page.getByRole('button', { name: '跳过本轮' }).click()
await page.getByRole('button', { name: '开始休息' }).click()
await page.waitForTimeout(18_000)
await shot('break.png')
await page.getByRole('button', { name: '暂停' }).click()
await page.getByRole('button', { name: '跳过本轮' }).click()

// Restore defaults before documenting the settings panel.
const settingsDialog = await openSettings()
await settingsDialog.getByRole('button', { name: '恢复默认' }).click()
await page.mouse.move(8, 8)
await page.waitForTimeout(2_500)
await settingsDialog.locator('.settings-panel__body').evaluate((element) => {
  element.scrollTop = 0
})
await page.waitForTimeout(200)
await shot('settings.png')
await settingsDialog
  .locator('.settings-group')
  .nth(1)
  .evaluate((element) => {
    element.scrollIntoView({ block: 'start' })
  })
await page.waitForTimeout(200)
await shot('settings-advanced.png')
await settingsDialog.getByRole('button', { name: '完成' }).click()
await settingsDialog.waitFor({ state: 'hidden' })

// Confirmation dialog for discarding an in-progress phase.
await page.getByRole('button', { name: '开始专注' }).click()
await page.getByRole('button', { name: '长休息', exact: true }).click()
await page.getByRole('alertdialog').waitFor()
await page.waitForTimeout(400)
await shot('confirm.png')
await page.getByRole('button', { name: '取消' }).click()

// Compact floating window keeps the running focus timer and primary controls.
await page.getByRole('button', { name: '缩略显示' }).click()
await page.getByRole('button', { name: '恢复完整窗口' }).waitFor()
await page.waitForTimeout(500)
await shot('compact.png')
await page.getByRole('button', { name: '恢复完整窗口' }).click()
await page.getByRole('button', { name: '缩略显示' }).waitFor()

await app.close()
await rm(profileDirectory, { recursive: true, force: true })
await rm(cacheDirectory, { recursive: true, force: true })

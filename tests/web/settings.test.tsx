import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '../../src/renderer/src/App'
import { DEFAULT_SETTINGS } from '../../src/shared/settings'
import type { AppSnapshot } from '../../src/shared/types'
import { installMockApi } from './helpers'

async function renderApp(initial: Partial<AppSnapshot> = {}) {
  const api = installMockApi(initial)
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('timer')
  return { api, user }
}

async function openSettings(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '设置' }))
  return screen.findByRole('dialog', { name: '设置' })
}

describe('settings panel structure', () => {
  it('shows the defaults with both auto-start options off', async () => {
    const { user } = await renderApp()
    const dialog = await openSettings(user)

    expect(within(dialog).getByRole('heading', { name: '设置' })).toBeInTheDocument()
    expect(within(dialog).getByRole('heading', { name: '计时时长' })).toBeInTheDocument()
    expect(within(dialog).getByRole('heading', { name: '自动继续' })).toBeInTheDocument()
    expect(within(dialog).getByRole('heading', { name: '提醒与窗口' })).toBeInTheDocument()

    expect(within(dialog).getByRole('textbox', { name: '专注时长（分钟）' })).toHaveValue('25')
    expect(within(dialog).getByRole('textbox', { name: '短休息时长（分钟）' })).toHaveValue('5')
    expect(within(dialog).getByRole('textbox', { name: '长休息时长（分钟）' })).toHaveValue('15')
    expect(within(dialog).getByRole('textbox', { name: '长休息间隔（个番茄）' })).toHaveValue('4')

    expect(within(dialog).getByRole('switch', { name: /专注结束后自动开始休息/ })).not.toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /休息结束后自动开始专注/ })).not.toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /提示音/ })).toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /桌面通知/ })).toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /窗口置顶/ })).not.toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /关闭窗口时最小化到托盘/ })).toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /开机自动启动/ })).not.toBeChecked()

    expect(within(dialog).getByText(/每完成 4 个专注后进入长休息/)).toBeInTheDocument()
    expect(within(dialog).getByText(/仅在计时自然结束时生效/)).toBeInTheDocument()
    expect(within(dialog).getByText('v1.0.0')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '恢复默认' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '完成' })).toBeInTheDocument()
  })

  it('traps keyboard focus inside the dialog, restores it on close and closes with Escape', async () => {
    const { user } = await renderApp()
    const settingsButton = screen.getByRole('button', { name: '设置' })

    await user.click(settingsButton)
    const dialog = await screen.findByRole('dialog', { name: '设置' })
    expect(dialog).toHaveFocus()

    await user.tab()
    const closeButton = within(dialog).getByRole('button', { name: '关闭设置' })
    expect(closeButton).toHaveFocus()

    await user.tab({ shift: true })
    expect(within(dialog).getByRole('button', { name: '完成' })).toHaveFocus()

    await user.tab()
    expect(closeButton).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: '完成' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(settingsButton).toHaveFocus())

    await user.click(settingsButton)
    expect(await screen.findByRole('dialog', { name: '设置' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(settingsButton).toHaveFocus())
  })
})

describe('editing settings', () => {
  it('updates durations from typed values and steppers, clamped to valid limits', async () => {
    const { api, user } = await renderApp()
    const dialog = await openSettings(user)

    const focusInput = within(dialog).getByRole('textbox', { name: '专注时长（分钟）' })
    const shortInput = within(dialog).getByRole('textbox', { name: '短休息时长（分钟）' })
    const longInput = within(dialog).getByRole('textbox', { name: '长休息时长（分钟）' })
    const intervalInput = within(dialog).getByRole('textbox', {
      name: '长休息间隔（个番茄）',
    })

    await user.clear(focusInput)
    await user.type(focusInput, '30')
    await waitFor(() => expect(api.updateSettings).toHaveBeenLastCalledWith({ focusMinutes: 30 }))

    const increaseShort = within(dialog).getByRole('button', { name: '增加短休息时长（分钟）' })
    await user.click(increaseShort)
    await waitFor(() => expect(shortInput).toHaveValue('6'))
    await user.click(increaseShort)
    await waitFor(() => expect(shortInput).toHaveValue('7'))
    expect(api.updateSettings).toHaveBeenLastCalledWith({ shortBreakMinutes: 7 })

    await user.click(within(dialog).getByRole('button', { name: '减少长休息时长（分钟）' }))
    await waitFor(() => expect(longInput).toHaveValue('14'))
    expect(api.updateSettings).toHaveBeenLastCalledWith({ longBreakMinutes: 14 })

    await user.click(within(dialog).getByRole('button', { name: '增加长休息间隔（个番茄）' }))
    await waitFor(() => expect(intervalInput).toHaveValue('5'))
    expect(api.updateSettings).toHaveBeenLastCalledWith({ longBreakInterval: 5 })
    expect(within(dialog).getByText(/每完成 5 个专注后进入长休息/)).toBeInTheDocument()

    // Out-of-range drafts are clamped when the field loses focus.
    await user.clear(focusInput)
    await user.type(focusInput, '999')
    await waitFor(() => expect(focusInput).toHaveValue('999'))
    await user.tab()
    await waitFor(() => expect(focusInput).toHaveValue('120'))
    await waitFor(() => expect(api.updateSettings).toHaveBeenLastCalledWith({ focusMinutes: 120 }))

    await user.clear(focusInput)
    await user.type(focusInput, '0')
    await waitFor(() => expect(focusInput).toHaveValue('0'))
    await user.tab()
    await waitFor(() => expect(focusInput).toHaveValue('1'))
    await waitFor(() => expect(api.updateSettings).toHaveBeenLastCalledWith({ focusMinutes: 1 }))

    await user.clear(focusInput)
    await user.type(focusInput, '30')
    await waitFor(() => expect(focusInput).toHaveValue('30'))
    await user.click(within(dialog).getByRole('button', { name: '完成' }))

    expect(screen.getByRole('timer')).toHaveTextContent('30:00')
    expect(screen.getByLabelText('下一次：短休息，7 分钟')).toBeInTheDocument()
  })

  it('saves every behavior switch independently and reflects the new state', async () => {
    const { api, user } = await renderApp()
    const dialog = await openSettings(user)

    const autoBreak = within(dialog).getByRole('switch', { name: /专注结束后自动开始休息/ })
    const autoFocus = within(dialog).getByRole('switch', { name: /休息结束后自动开始专注/ })
    await user.click(autoBreak)
    await waitFor(() => expect(autoBreak).toBeChecked())
    expect(autoFocus).not.toBeChecked()
    expect(api.updateSettings).toHaveBeenLastCalledWith({ autoStartBreaks: true })

    await user.click(autoFocus)
    await waitFor(() => expect(autoFocus).toBeChecked())
    expect(autoBreak).toBeChecked()
    expect(api.updateSettings).toHaveBeenLastCalledWith({ autoStartFocus: true })

    const sound = within(dialog).getByRole('switch', { name: /提示音/ })
    await user.click(sound)
    await waitFor(() => expect(sound).not.toBeChecked())
    expect(api.updateSettings).toHaveBeenLastCalledWith({ soundEnabled: false })

    const notifications = within(dialog).getByRole('switch', { name: /桌面通知/ })
    await user.click(notifications)
    await waitFor(() => expect(notifications).not.toBeChecked())
    expect(api.updateSettings).toHaveBeenLastCalledWith({ notificationsEnabled: false })

    const alwaysOnTop = within(dialog).getByRole('switch', { name: /窗口置顶/ })
    await user.click(alwaysOnTop)
    await waitFor(() => expect(alwaysOnTop).toBeChecked())
    expect(api.updateSettings).toHaveBeenLastCalledWith({ alwaysOnTop: true })

    const minimizeToTray = within(dialog).getByRole('switch', {
      name: /关闭窗口时最小化到托盘/,
    })
    await user.click(minimizeToTray)
    await waitFor(() => expect(minimizeToTray).not.toBeChecked())
    expect(api.updateSettings).toHaveBeenLastCalledWith({ minimizeToTray: false })

    const launchAtLogin = within(dialog).getByRole('switch', { name: /开机自动启动/ })
    await user.click(launchAtLogin)
    await waitFor(() => expect(launchAtLogin).toBeChecked())
    expect(api.updateSettings).toHaveBeenLastCalledWith({ launchAtLogin: true })
  })

  it('restores defaults, keeps the dialog open, and shows a confirmation toast', async () => {
    const { api, user } = await renderApp({
      settings: {
        ...DEFAULT_SETTINGS,
        focusMinutes: 45,
        autoStartBreaks: true,
        autoStartFocus: true,
        soundEnabled: false,
        alwaysOnTop: true,
      },
      durationMs: 45 * 60_000,
      remainingMs: 45 * 60_000,
    })
    const dialog = await openSettings(user)

    expect(within(dialog).getByRole('textbox', { name: '专注时长（分钟）' })).toHaveValue('45')
    expect(within(dialog).getByRole('switch', { name: /专注结束后自动开始休息/ })).toBeChecked()

    await user.click(within(dialog).getByRole('button', { name: '恢复默认' }))

    expect(await screen.findByText('已恢复默认设置')).toBeInTheDocument()
    expect(api.resetSettings).toHaveBeenCalledTimes(1)
    expect(within(dialog).getByRole('textbox', { name: '专注时长（分钟）' })).toHaveValue('25')
    expect(within(dialog).getByRole('switch', { name: /专注结束后自动开始休息/ })).not.toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /休息结束后自动开始专注/ })).not.toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /提示音/ })).toBeChecked()
    expect(within(dialog).getByRole('switch', { name: /窗口置顶/ })).not.toBeChecked()
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '完成' }))
    expect(screen.getByRole('timer')).toHaveTextContent('25:00')
    expect(screen.getByRole('button', { name: '开始专注' })).toBeEnabled()
    expect(screen.getByLabelText('下一次：短休息，5 分钟')).toBeInTheDocument()
  })
})

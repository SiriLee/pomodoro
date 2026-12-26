import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from '../../src/renderer/src/App'
import { playCompletionChime } from '../../src/renderer/src/audio'
import { DEFAULT_SETTINGS } from '../../src/shared/settings'
import type { AppSnapshot } from '../../src/shared/types'
import { installMockApi } from './helpers'

vi.mock('../../src/renderer/src/audio', () => ({
  playCompletionChime: vi.fn(),
}))

async function renderApp(initial: Partial<AppSnapshot> = {}) {
  const api = installMockApi(initial)
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('timer')
  return { api, user }
}

describe('timer screen', () => {
  it('shows the default 25-minute focus timer with today’s statistics', async () => {
    await renderApp()

    expect(screen.getByRole('timer')).toHaveTextContent('25:00')
    expect(screen.getByRole('timer')).toHaveAttribute('aria-label', '剩余 25 分')
    expect(screen.getByRole('button', { name: '开始专注' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '专注' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '短休息' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: '长休息' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: '重置本轮' })).toBeDisabled()

    expect(screen.getByLabelText('本轮已完成 0 个番茄，共 4 个')).toBeInTheDocument()
    expect(screen.getByLabelText('下一次：短休息，5 分钟')).toBeInTheDocument()

    const today = screen.getByRole('region', { name: '今日专注统计' })
    expect(within(today).getByText('12月26日 周六')).toBeInTheDocument()
    expect(within(today).getByText('完成番茄')).toBeInTheDocument()
    expect(within(today).getByText('专注时长')).toBeInTheDocument()
    expect(within(today).getAllByText('0')).toHaveLength(2)
  })

  it('renders pushed running state, pauses and resets through the bridge', async () => {
    const { api, user } = await renderApp()

    await user.click(screen.getByRole('button', { name: '开始专注' }))
    expect(api.toggleTimer).toHaveBeenCalledTimes(1)

    act(() =>
      api.emitState({
        status: 'running',
        remainingMs: 1_470_000,
        cycleProgress: 2,
        stats: { date: '2026-12-26', completedSessions: 2, focusMinutes: 50 },
      }),
    )

    expect(screen.getByRole('timer')).toHaveTextContent('24:30')
    expect(screen.getByRole('timer')).toHaveAttribute('aria-label', '剩余 24 分 30 秒')
    expect(screen.getByRole('button', { name: '暂停' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '重置本轮' })).toBeEnabled()
    expect(screen.getByLabelText('本轮已完成 2 个番茄，共 4 个')).toBeInTheDocument()
    expect(screen.getByText('专注中', { selector: '.timer-ring__status' })).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('50')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '暂停' }))
    expect(api.toggleTimer).toHaveBeenCalledTimes(2)

    act(() => api.emitState({ status: 'paused', remainingMs: 1_440_000 }))
    expect(screen.getByRole('button', { name: '继续' })).toBeEnabled()
    expect(screen.getByText('已暂停', { selector: '.timer-ring__status' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '重置本轮' }))
    expect(api.resetTimer).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: '跳过本轮' }))
    expect(api.skipPhase).toHaveBeenCalledTimes(1)
  })

  it('switches to break styling and updates labels, hint and action text', async () => {
    const { api } = await renderApp({
      phase: 'shortBreak',
      durationMs: 5 * 60_000,
      remainingMs: 5 * 60_000,
      nextPhase: 'focus',
      cycleProgress: 2,
      longBreakInterval: 4,
    })

    expect(screen.getByRole('button', { name: '短休息' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '开始休息' })).toBeEnabled()
    expect(screen.getByLabelText('下一次：专注，25 分钟')).toBeInTheDocument()
    expect(screen.getByText('准备短休息', { selector: '.timer-ring__status' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('05:00')
    expect(screen.getByLabelText('本轮已完成 2 个番茄，共 4 个')).toBeInTheDocument()
    expect(document.querySelector('.app')).toHaveAttribute('data-phase', 'shortBreak')

    act(() =>
      api.emitState({
        phase: 'longBreak',
        durationMs: 15 * 60_000,
        remainingMs: 15 * 60_000,
        cycleProgress: 4,
        nextPhase: 'focus',
      }),
    )
    expect(screen.getByRole('button', { name: '长休息' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('本轮已完成 4 个番茄，共 4 个')).toBeInTheDocument()
    expect(screen.getByText('准备长休息', { selector: '.timer-ring__status' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('15:00')
  })

  it('keeps stats empty for a fresh day and shows the current date', async () => {
    await renderApp({
      stats: { date: '2027-01-01', completedSessions: 0, focusMinutes: 0 },
    })
    const today = screen.getByRole('region', { name: '今日专注统计' })
    expect(within(today).getByText('1月1日 周五')).toBeInTheDocument()
  })
})

describe('phase switching', () => {
  it('switches phases directly while idle', async () => {
    const { api, user } = await renderApp()

    await user.click(screen.getByRole('button', { name: '短休息' }))

    expect(api.setPhase).toHaveBeenCalledWith('shortBreak')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '短休息' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
  })

  it('asks for confirmation before discarding a running phase, and allows cancelling', async () => {
    const { api, user } = await renderApp({
      status: 'running',
      remainingMs: 20 * 60_000,
    })

    await user.click(screen.getByRole('button', { name: '短休息' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByRole('heading', { name: '切换到短休息？' })).toBeInTheDocument()
    expect(within(dialog).getByText(/本轮进度不会保留/)).toBeInTheDocument()
    expect(api.setPhase).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(api.setPhase).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '暂停' })).toBeEnabled()
  })

  it('confirms a phase switch and dismisses the dialog with Escape', async () => {
    const { api, user } = await renderApp({
      status: 'paused',
      remainingMs: 12 * 60_000,
    })

    await user.click(screen.getByRole('button', { name: '长休息' }))
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(api.setPhase).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '长休息' }))
    await user.click(await screen.findByRole('button', { name: '切换阶段' }))

    expect(api.setPhase).toHaveBeenCalledWith('longBreak')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '长休息' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
  })
})

describe('keyboard shortcuts', () => {
  it('starts, pauses, resets and skips from the keyboard when focus is not in a control', async () => {
    const { api, user } = await renderApp()

    await user.keyboard(' ')
    await user.keyboard('r')
    await user.keyboard('s')

    expect(api.toggleTimer).toHaveBeenCalledTimes(1)
    expect(api.resetTimer).toHaveBeenCalledTimes(1)
    expect(api.skipPhase).toHaveBeenCalledTimes(1)
  })

  it('opens settings with Ctrl+, and closes it with Escape', async () => {
    const { user } = await renderApp()

    await user.keyboard('{Control>},{/Control}')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not hijack typing inside inputs', async () => {
    const { api, user } = await renderApp()
    await user.click(screen.getByRole('button', { name: '设置' }))
    const input = await screen.findByRole('textbox', { name: '专注时长（分钟）' })

    await user.click(input)
    await user.keyboard('r')
    await user.keyboard('s')

    expect(api.resetTimer).not.toHaveBeenCalled()
    expect(api.skipPhase).not.toHaveBeenCalled()
  })
})

describe('completion sound', () => {
  it('plays a chime on phase completion only while sound is enabled', async () => {
    const { api } = await renderApp()
    const chime = vi.mocked(playCompletionChime)

    act(() =>
      api.emitCompletion({
        completedPhase: 'focus',
        nextPhase: 'shortBreak',
        autoStarted: false,
        completedDurationMs: 25 * 60_000,
      }),
    )
    expect(chime).toHaveBeenCalledTimes(1)
    expect(chime).toHaveBeenCalledWith('focus')

    act(() => api.emitState({ settings: { ...DEFAULT_SETTINGS, soundEnabled: false } }))
    act(() =>
      api.emitCompletion({
        completedPhase: 'shortBreak',
        nextPhase: 'focus',
        autoStarted: false,
        completedDurationMs: 5 * 60_000,
      }),
    )
    expect(chime).toHaveBeenCalledTimes(1)
  })
})

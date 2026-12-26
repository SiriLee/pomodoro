import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '../../src/renderer/src/App'
import type { AppSnapshot } from '../../src/shared/types'
import { installMockApi } from './helpers'

async function renderApp(initial: Partial<AppSnapshot> = {}) {
  const api = installMockApi(initial)
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('timer')
  return { api, user }
}

describe('compact floating window', () => {
  it('shrinks the UI while keeping the countdown and pause control usable', async () => {
    const { api, user } = await renderApp({
      status: 'running',
      remainingMs: 24 * 60_000 + 30_000,
    })

    await user.click(screen.getByRole('button', { name: '缩略显示' }))
    expect(api.setMiniMode).toHaveBeenCalledWith(true)

    expect(screen.getByRole('timer')).toHaveTextContent('24:30')
    expect(screen.getByRole('timer')).toHaveAttribute('aria-label', '剩余 24 分 30 秒')
    expect(screen.getByRole('button', { name: '暂停' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '恢复完整窗口' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: '设置' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '今日专注统计' })).not.toBeInTheDocument()
    expect(document.querySelector('.app')).toHaveAttribute('data-window-mode', 'mini')

    await user.click(screen.getByRole('button', { name: '暂停' }))
    expect(api.toggleTimer).toHaveBeenCalledTimes(1)

    act(() => api.emitState({ status: 'paused', remainingMs: 24 * 60_000 }))
    expect(screen.getByRole('button', { name: '继续' })).toBeEnabled()
    expect(screen.getByText('已暂停', { selector: '.mini__status' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '继续' }))
    expect(api.toggleTimer).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: '恢复完整窗口' }))
    expect(api.setMiniMode).toHaveBeenCalledWith(false)
    expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '专注', pressed: true })).toBeInTheDocument()
    expect(document.querySelector('.app')).toHaveAttribute('data-window-mode', 'full')
  })

  it('shows break labels and lets the primary button start a break', async () => {
    const { api, user } = await renderApp({
      phase: 'shortBreak',
      durationMs: 5 * 60_000,
      remainingMs: 5 * 60_000,
      nextPhase: 'focus',
    })
    act(() => api.emitState({ windowMode: 'mini' }))

    expect(screen.getByRole('timer')).toHaveTextContent('05:00')
    expect(screen.getByText('准备短休息', { selector: '.mini__status' })).toBeInTheDocument()
    expect(document.querySelector('.app')).toHaveAttribute('data-phase', 'shortBreak')

    await user.click(screen.getByRole('button', { name: '开始休息' }))
    expect(api.toggleTimer).toHaveBeenCalledTimes(1)

    act(() => api.emitState({ status: 'running', remainingMs: 4 * 60_000 + 50_000 }))
    expect(screen.getByRole('button', { name: '暂停' })).toBeEnabled()
    expect(screen.getByText('短休息中', { selector: '.mini__status' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('04:50')
  })

  it('closes overlays on entering compact mode and keeps only the space shortcut', async () => {
    const { api, user } = await renderApp()

    await user.click(screen.getByRole('button', { name: '设置' }))
    expect(await screen.findByRole('dialog', { name: '设置' })).toBeInTheDocument()

    act(() => api.emitState({ windowMode: 'mini' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.keyboard(' ')
    await user.keyboard('r')
    await user.keyboard('s')
    await user.keyboard('{Control>},{/Control}')

    expect(api.toggleTimer).toHaveBeenCalledTimes(1)
    expect(api.resetTimer).not.toHaveBeenCalled()
    expect(api.skipPhase).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    act(() => api.emitState({ windowMode: 'full' }))
    expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '../../src/renderer/src/App'
import type { UpdateState } from '../../src/shared/updates'
import { installMockApi } from './helpers'

const UPDATE_IDLE: UpdateState = {
  status: 'idle',
  currentVersion: '1.0.0',
  version: null,
  percent: null,
  message: null,
  reason: null,
}

async function renderApp(updateState: UpdateState) {
  const api = installMockApi({}, updateState)
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('timer')
  return { api, user }
}

async function openSettings(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '设置' }))
  return screen.findByRole('dialog', { name: '设置' })
}

describe('in-app updates', () => {
  it('checks for updates from the settings panel', async () => {
    const { api, user } = await renderApp(UPDATE_IDLE)
    const dialog = await openSettings(user)

    expect(within(dialog).getByRole('heading', { name: '应用更新' })).toBeInTheDocument()
    expect(await within(dialog).findByText('自动更新已开启')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '检查更新' }))
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('installs a downloaded update from the prompt or from settings', async () => {
    const { api, user } = await renderApp({
      ...UPDATE_IDLE,
      status: 'downloaded',
      version: '1.2.0',
      percent: 100,
    })

    const prompt = await screen.findByRole('region', { name: '应用更新提示' })
    expect(within(prompt).getByText('新版本 v1.2.0 已就绪')).toBeInTheDocument()

    await user.click(within(prompt).getByRole('button', { name: '重启并安装' }))
    expect(api.installUpdate).toHaveBeenCalledTimes(1)

    await user.click(within(prompt).getByRole('button', { name: '稍后安装' }))
    expect(screen.queryByRole('region', { name: '应用更新提示' })).not.toBeInTheDocument()

    const dialog = await openSettings(user)
    expect(within(dialog).getByText('新版本 v1.2.0 已就绪')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '重启并安装' }))
    expect(api.installUpdate).toHaveBeenCalledTimes(2)
  })

  it('shows download progress and reacts to live status changes', async () => {
    const { api, user } = await renderApp({
      ...UPDATE_IDLE,
      status: 'downloading',
      version: '1.2.0',
      percent: 40,
    })
    const dialog = await openSettings(user)

    expect(await within(dialog).findByText('正在下载 v1.2.0')).toBeInTheDocument()
    expect(within(dialog).getByText('已完成 40%')).toBeInTheDocument()
    expect(within(dialog).getByRole('progressbar', { name: '更新下载进度' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    )
    expect(within(dialog).queryByRole('button', { name: '检查更新' })).not.toBeInTheDocument()

    act(() => {
      api.emitUpdateState({
        ...UPDATE_IDLE,
        status: 'downloaded',
        version: '1.2.0',
        percent: 100,
      })
    })

    expect(within(dialog).getByText('新版本 v1.2.0 已就绪')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '重启并安装' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('explains why updates are unavailable and offers a retry after an error', async () => {
    const { api, user } = await renderApp({
      ...UPDATE_IDLE,
      status: 'disabled',
      reason: 'portable',
    })
    let dialog = await openSettings(user)

    expect(await within(dialog).findByText('便携版不支持应用内更新')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '检查更新' })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '完成' }))

    act(() => {
      api.emitUpdateState({
        ...UPDATE_IDLE,
        status: 'error',
        message: 'getaddrinfo ENOTFOUND github.com',
      })
    })

    dialog = await openSettings(user)
    expect(await within(dialog).findByText('检查更新失败')).toBeInTheDocument()
    const retry = within(dialog).getByRole('button', { name: '重试' })
    await user.click(retry)
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
  })
})

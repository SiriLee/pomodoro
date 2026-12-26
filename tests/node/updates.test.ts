import { describe, expect, it } from 'vitest'
import {
  canInstallUpdate,
  canStartUpdateCheck,
  clampUpdatePercent,
  createUpdateState,
  describeUpdateState,
} from '../../src/shared/updates'
import type { UpdateState } from '../../src/shared/updates'

function state(patch: Partial<UpdateState>): UpdateState {
  return { ...createUpdateState('1.1.0', null), ...patch }
}

describe('update state helpers', () => {
  it('starts disabled with a reason when updates are unavailable', () => {
    expect(createUpdateState('1.1.0', 'portable')).toEqual({
      status: 'disabled',
      currentVersion: '1.1.0',
      version: null,
      percent: null,
      message: null,
      reason: 'portable',
    })
    expect(createUpdateState('1.1.0', null).status).toBe('idle')
  })

  it('only allows a new check outside an active check, download or ready update', () => {
    expect(canStartUpdateCheck(state({ status: 'idle' }))).toBe(true)
    expect(canStartUpdateCheck(state({ status: 'up-to-date' }))).toBe(true)
    expect(canStartUpdateCheck(state({ status: 'error' }))).toBe(true)

    expect(canStartUpdateCheck(state({ status: 'disabled' }))).toBe(false)
    expect(canStartUpdateCheck(state({ status: 'checking' }))).toBe(false)
    expect(canStartUpdateCheck(state({ status: 'available' }))).toBe(false)
    expect(canStartUpdateCheck(state({ status: 'downloading' }))).toBe(false)
    expect(canStartUpdateCheck(state({ status: 'downloaded' }))).toBe(false)
  })

  it('only installs after the download has completed', () => {
    expect(canInstallUpdate(state({ status: 'downloaded' }))).toBe(true)
    expect(canInstallUpdate(state({ status: 'downloading', percent: 80 }))).toBe(false)
    expect(canInstallUpdate(state({ status: 'up-to-date' }))).toBe(false)
  })

  it('clamps download percentages to whole numbers in range', () => {
    expect(clampUpdatePercent(-5)).toBe(0)
    expect(clampUpdatePercent(0)).toBe(0)
    expect(clampUpdatePercent(42.6)).toBe(43)
    expect(clampUpdatePercent(100)).toBe(100)
    expect(clampUpdatePercent(150)).toBe(100)
    expect(clampUpdatePercent(Number.NaN)).toBe(0)
    expect(clampUpdatePercent(Number.POSITIVE_INFINITY)).toBe(0)
  })
})

describe('update status copy', () => {
  it('describes the idle, checking and up-to-date states', () => {
    expect(describeUpdateState(null)).toMatchObject({ title: '正在读取更新状态…', action: null })
    expect(describeUpdateState(state({ status: 'idle' }))).toMatchObject({
      title: '自动更新已开启',
      action: 'check',
      actionLabel: '检查更新',
      busy: false,
    })
    expect(describeUpdateState(state({ status: 'checking' }))).toMatchObject({
      title: '正在检查更新…',
      action: 'check',
      actionLabel: '检查中…',
      busy: true,
    })
    expect(describeUpdateState(state({ status: 'up-to-date' }))).toMatchObject({
      title: '已是最新版本',
      action: 'check',
      actionLabel: '检查更新',
    })
  })

  it('shows progress while downloading and an install action once ready', () => {
    expect(
      describeUpdateState(state({ status: 'downloading', version: '1.2.0', percent: 40 })),
    ).toMatchObject({
      title: '正在下载 v1.2.0',
      detail: '已完成 40%',
      action: null,
      actionLabel: null,
    })
    expect(
      describeUpdateState(state({ status: 'downloaded', version: '1.2.0', percent: 100 })),
    ).toMatchObject({
      title: '新版本 v1.2.0 已就绪',
      detail: '重启应用即可完成安装。',
      action: 'install',
      actionLabel: '重启并安装',
      busy: false,
    })
  })

  it('offers a retry after an error and explains unavailable builds', () => {
    expect(describeUpdateState(state({ status: 'error', message: 'offline' }))).toMatchObject({
      title: '检查更新失败',
      action: 'check',
      actionLabel: '重试',
    })
    expect(describeUpdateState(state({ status: 'disabled', reason: 'portable' }))).toMatchObject({
      title: '便携版不支持应用内更新',
      action: null,
    })
    expect(describeUpdateState(state({ status: 'disabled', reason: 'development' }))).toMatchObject(
      {
        title: '开发环境不检查更新',
        action: null,
      },
    )
    expect(describeUpdateState(state({ status: 'disabled', reason: 'platform' }))).toMatchObject({
      title: '当前系统不支持应用内更新',
      action: null,
    })
  })
})

export type UpdateUnavailableReason = 'development' | 'portable' | 'platform'

export type UpdateStatus =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error'

export interface UpdateState {
  status: UpdateStatus
  /** Version currently installed, so the UI can show it without another IPC call. */
  currentVersion: string
  /** Version being checked, downloaded or ready to install, when known. */
  version: string | null
  /** Download progress in the range 0–100. */
  percent: number | null
  /** Raw updater error text, kept for diagnostics and tooltips. */
  message: string | null
  /** Set only when automatic updates are unavailable in this build. */
  reason: UpdateUnavailableReason | null
}

export function createUpdateState(
  currentVersion: string,
  reason: UpdateUnavailableReason | null,
): UpdateState {
  return {
    status: reason ? 'disabled' : 'idle',
    currentVersion,
    version: null,
    percent: null,
    message: null,
    reason,
  }
}

/** A new check is only useful outside an active check, download or ready update. */
export function canStartUpdateCheck(state: UpdateState): boolean {
  return state.status === 'idle' || state.status === 'up-to-date' || state.status === 'error'
}

export function canInstallUpdate(state: UpdateState): boolean {
  return state.status === 'downloaded'
}

export function clampUpdatePercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

export interface UpdateDescription {
  title: string
  detail: string
  action: 'check' | 'install' | null
  actionLabel: string | null
  busy: boolean
}

const DISABLED_COPY: Record<UpdateUnavailableReason, { title: string; detail: string }> = {
  development: {
    title: '开发环境不检查更新',
    detail: '打包后的 Windows 安装版支持应用内更新。',
  },
  portable: {
    title: '便携版不支持应用内更新',
    detail: '请前往 GitHub Releases 下载新版本。',
  },
  platform: {
    title: '当前系统不支持应用内更新',
    detail: '应用内更新仅支持 Windows 安装版。',
  },
}

/**
 * Turns the updater state into the copy shown in the settings panel. Shared so the
 * status wording stays consistent and can be unit tested without rendering React.
 */
export function describeUpdateState(state: UpdateState | null): UpdateDescription {
  if (!state) {
    return {
      title: '正在读取更新状态…',
      detail: '稍候即可检查新版本。',
      action: null,
      actionLabel: null,
      busy: true,
    }
  }

  if (state.status === 'disabled') {
    const copy = DISABLED_COPY[state.reason ?? 'platform']
    return { ...copy, action: null, actionLabel: null, busy: false }
  }

  switch (state.status) {
    case 'idle':
      return {
        title: '自动更新已开启',
        detail: '启动后会自动检查新版本。',
        action: 'check',
        actionLabel: '检查更新',
        busy: false,
      }
    case 'checking':
      return {
        title: '正在检查更新…',
        detail: '正在连接 GitHub Releases。',
        action: 'check',
        actionLabel: '检查中…',
        busy: true,
      }
    case 'available':
      return {
        title: `发现新版本 v${state.version ?? ''}`,
        detail: '即将开始在后台下载。',
        action: null,
        actionLabel: null,
        busy: true,
      }
    case 'downloading':
      return {
        title: `正在下载 v${state.version ?? ''}`,
        detail: `已完成 ${state.percent ?? 0}%`,
        action: null,
        actionLabel: null,
        busy: true,
      }
    case 'downloaded':
      return {
        title: `新版本 v${state.version ?? ''} 已就绪`,
        detail: '重启应用即可完成安装。',
        action: 'install',
        actionLabel: '重启并安装',
        busy: false,
      }
    case 'up-to-date':
      return {
        title: '已是最新版本',
        detail: '当前已安装最新正式版。',
        action: 'check',
        actionLabel: '检查更新',
        busy: false,
      }
    case 'error':
      return {
        title: '检查更新失败',
        detail: '请检查网络连接后重试。',
        action: 'check',
        actionLabel: '重试',
        busy: false,
      }
  }
}

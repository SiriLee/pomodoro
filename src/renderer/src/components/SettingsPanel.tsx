import type { Settings } from '@shared/types'
import type { NumericSettingKey } from '@shared/settings'
import { SETTINGS_LIMITS } from '@shared/settings'
import { describeUpdateState } from '@shared/updates'
import type { UpdateState } from '@shared/updates'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { CloseIcon } from './icons'
import { NumberStepper } from './NumberStepper'
import { ToggleRow } from './ToggleRow'

interface SettingsPanelProps {
  settings: Settings
  version: string
  updateState: UpdateState | null
  onChange: (patch: Partial<Settings>) => void
  onClose: () => void
  onResetDefaults: () => void
  onCheckForUpdates: () => void
  onInstallUpdate: () => void
}

interface DurationField {
  key: NumericSettingKey
  id: string
  label: string
  unit: string
  ariaLabel: string
}

const DURATION_FIELDS: readonly DurationField[] = [
  {
    key: 'focusMinutes',
    id: 'setting-focus-minutes',
    label: '专注时长',
    unit: '分钟',
    ariaLabel: '专注时长（分钟）',
  },
  {
    key: 'shortBreakMinutes',
    id: 'setting-short-break-minutes',
    label: '短休息',
    unit: '分钟',
    ariaLabel: '短休息时长（分钟）',
  },
  {
    key: 'longBreakMinutes',
    id: 'setting-long-break-minutes',
    label: '长休息',
    unit: '分钟',
    ariaLabel: '长休息时长（分钟）',
  },
  {
    key: 'longBreakInterval',
    id: 'setting-long-break-interval',
    label: '长休息间隔',
    unit: '个番茄',
    ariaLabel: '长休息间隔（个番茄）',
  },
]

function numericPatch<K extends NumericSettingKey>(key: K, value: number): Pick<Settings, K> {
  return { [key]: value } as Pick<Settings, K>
}

export function SettingsPanel({
  settings,
  version,
  updateState,
  onChange,
  onClose,
  onResetDefaults,
  onCheckForUpdates,
  onInstallUpdate,
}: SettingsPanelProps) {
  const panelRef = useFocusTrap<HTMLDivElement>(true)
  const updateCopy = describeUpdateState(updateState)

  return (
    <div className="modal-backdrop">
      <div
        className="settings-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        ref={panelRef}
        tabIndex={-1}
      >
        <header className="settings-panel__header">
          <div>
            <h2 id="settings-title" className="settings-panel__title">
              设置
            </h2>
            <p className="settings-panel__subtitle">调整成适合你的节奏</p>
          </div>
          <button
            type="button"
            className="window-button"
            aria-label="关闭设置"
            title="关闭设置 (Esc)"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>

        <div className="settings-panel__body">
          <section className="settings-group" aria-labelledby="settings-timing">
            <h3 id="settings-timing" className="settings-group__title">
              计时时长
            </h3>
            {DURATION_FIELDS.map((field) => {
              const limits = SETTINGS_LIMITS[field.key]
              return (
                <div className="setting-row" key={field.key}>
                  <label className="setting-row__label" htmlFor={field.id}>
                    {field.label}
                  </label>
                  <NumberStepper
                    id={field.id}
                    value={settings[field.key]}
                    min={limits.min}
                    max={limits.max}
                    unit={field.unit}
                    ariaLabel={field.ariaLabel}
                    onChange={(value) => onChange(numericPatch(field.key, value))}
                  />
                </div>
              )
            })}
            <p className="settings-group__note">
              每完成 {settings.longBreakInterval}{' '}
              个专注后进入长休息。计时进行中时，新时长从下一轮或重置后生效。
            </p>
          </section>

          <section className="settings-group" aria-labelledby="settings-auto">
            <h3 id="settings-auto" className="settings-group__title">
              自动继续
            </h3>
            <ToggleRow
              title="专注结束后自动开始休息"
              description="关闭时，专注结束后会等待你手动开始休息"
              checked={settings.autoStartBreaks}
              onChange={(checked) => onChange({ autoStartBreaks: checked })}
            />
            <ToggleRow
              title="休息结束后自动开始专注"
              description="关闭时，休息结束后会等待你手动开始专注"
              checked={settings.autoStartFocus}
              onChange={(checked) => onChange({ autoStartFocus: checked })}
            />
            <p className="settings-group__note">
              仅在计时自然结束时生效；手动跳过或切换阶段不会自动开始。
            </p>
          </section>

          <section className="settings-group" aria-labelledby="settings-behavior">
            <h3 id="settings-behavior" className="settings-group__title">
              提醒与窗口
            </h3>
            <ToggleRow
              title="提示音"
              description="阶段完成时播放柔和的提示音"
              checked={settings.soundEnabled}
              onChange={(checked) => onChange({ soundEnabled: checked })}
            />
            <ToggleRow
              title="桌面通知"
              description="阶段完成或更新就绪时发送 Windows 系统通知"
              checked={settings.notificationsEnabled}
              onChange={(checked) => onChange({ notificationsEnabled: checked })}
            />
            <ToggleRow
              title="窗口置顶"
              description="让计时器始终显示在其他窗口上方"
              checked={settings.alwaysOnTop}
              onChange={(checked) => onChange({ alwaysOnTop: checked })}
            />
            <ToggleRow
              title="关闭窗口时最小化到托盘"
              description="计时在后台继续，可从托盘重新打开窗口"
              checked={settings.minimizeToTray}
              onChange={(checked) => onChange({ minimizeToTray: checked })}
            />
            <ToggleRow
              title="开机自动启动"
              description="登录 Windows 后在后台启动并最小化到托盘"
              checked={settings.launchAtLogin}
              onChange={(checked) => onChange({ launchAtLogin: checked })}
            />
          </section>

          <section className="settings-group" aria-labelledby="settings-updates">
            <h3 id="settings-updates" className="settings-group__title">
              应用更新
            </h3>
            <div className="update-row">
              <div className="update-row__copy">
                <span className="update-row__title">{updateCopy.title}</span>
                <span
                  className="update-row__detail"
                  title={
                    updateState?.status === 'error' ? (updateState.message ?? undefined) : undefined
                  }
                >
                  {updateCopy.detail}
                </span>
              </div>
              {updateCopy.actionLabel && updateCopy.action && (
                <button
                  type="button"
                  className={
                    updateCopy.action === 'install'
                      ? 'primary-button primary-button--compact update-row__button'
                      : 'soft-button update-row__button'
                  }
                  disabled={updateCopy.busy}
                  onClick={updateCopy.action === 'install' ? onInstallUpdate : onCheckForUpdates}
                >
                  {updateCopy.actionLabel}
                </button>
              )}
            </div>
            {updateState?.status === 'downloading' && (
              <div
                className="update-progress"
                role="progressbar"
                aria-label="更新下载进度"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={updateState.percent ?? 0}
              >
                <span style={{ width: `${updateState.percent ?? 0}%` }} />
              </div>
            )}
            <p className="settings-group__note">
              安装版会在启动后自动检查并在后台下载更新；退出应用时会自动安装，也可以在这里立即重启安装。
            </p>
          </section>
        </div>

        <footer className="settings-panel__footer">
          <div className="settings-panel__footer-meta">
            <button type="button" className="text-button" onClick={onResetDefaults}>
              恢复默认
            </button>
            <span className="settings-panel__version">v{version}</span>
          </div>
          <button
            type="button"
            className="primary-button primary-button--compact"
            onClick={onClose}
          >
            完成
          </button>
        </footer>
      </div>
    </div>
  )
}

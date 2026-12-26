import { BrandMark } from './BrandMark'
import { CloseIcon, CompactIcon, MinusIcon, SettingsIcon } from './icons'

interface TitleBarProps {
  closeToTray: boolean
  onOpenSettings: () => void
  onEnterMini: () => void
  onMinimize: () => void
  onClose: () => void
}

export function TitleBar({
  closeToTray,
  onOpenSettings,
  onEnterMini,
  onMinimize,
  onClose,
}: TitleBarProps) {
  return (
    <header className="titlebar">
      <div className="titlebar__brand">
        <BrandMark />
        <span>番茄钟</span>
      </div>

      <div className="titlebar__actions">
        <button
          type="button"
          className="window-button"
          aria-label="设置"
          title="设置 (Ctrl + ,)"
          onClick={onOpenSettings}
        >
          <SettingsIcon />
        </button>
        <span className="titlebar__divider" aria-hidden="true" />
        <button
          type="button"
          className="window-button"
          aria-label="缩略显示"
          title="缩略显示"
          onClick={onEnterMini}
        >
          <CompactIcon />
        </button>
        <button
          type="button"
          className="window-button"
          aria-label="最小化"
          title="最小化"
          onClick={onMinimize}
        >
          <MinusIcon />
        </button>
        <button
          type="button"
          className="window-button window-button--close"
          aria-label="关闭窗口"
          title={closeToTray ? '关闭到托盘' : '关闭'}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
    </header>
  )
}

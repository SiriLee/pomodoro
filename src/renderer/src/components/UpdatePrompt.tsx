import { CloseIcon } from './icons'

interface UpdatePromptProps {
  version: string
  onInstall: () => void
  onDismiss: () => void
}

/**
 * Non-modal prompt shown once a downloaded update is ready. It stays out of the timer
 * layout so focus mode is not interrupted; quitting the app also installs the update.
 */
export function UpdatePrompt({ version, onInstall, onDismiss }: UpdatePromptProps) {
  return (
    <div className="update-prompt" role="region" aria-label="应用更新提示">
      <span className="update-prompt__text">新版本 v{version} 已就绪</span>
      <button type="button" className="update-prompt__install" onClick={onInstall}>
        重启并安装
      </button>
      <button
        type="button"
        className="update-prompt__dismiss"
        aria-label="稍后安装"
        title="稍后安装"
        onClick={onDismiss}
      >
        <CloseIcon />
      </button>
    </div>
  )
}

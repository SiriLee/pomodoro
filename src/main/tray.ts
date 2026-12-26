import { Menu, Tray, nativeImage } from 'electron'
import { trayStatusLabel } from '../shared/labels'
import type { AppSnapshot } from '../shared/types'

export interface TrayCallbacks {
  onToggle: () => void
  onReset: () => void
  onSkip: () => void
  onShow: () => void
  onQuit: () => void
}

/**
 * System tray integration. Menu rebuilds are limited to phase/status changes so an open
 * context menu is not replaced while the user is reading it, while the tooltip can
 * safely refresh with the countdown.
 */
export class AppTray {
  private tray: Tray | null = null
  private menuSignature = ''
  private tooltip = ''

  constructor(private readonly callbacks: TrayCallbacks) {}

  get isAvailable(): boolean {
    return this.tray !== null && !this.tray.isDestroyed()
  }

  create(iconPath: string): void {
    try {
      const icon = nativeImage.createFromPath(iconPath)
      if (icon.isEmpty()) throw new Error(`Tray icon not found or empty: ${iconPath}`)

      const tray = new Tray(icon)
      tray.on('click', () => this.callbacks.onShow())
      tray.on('double-click', () => this.callbacks.onShow())
      this.tray = tray
      this.tooltip = ''
      this.menuSignature = ''
    } catch (error) {
      console.error('System tray is unavailable; close will quit the app instead.', error)
      this.tray = null
    }
  }

  update(snapshot: AppSnapshot, tooltip: string): void {
    const tray = this.tray
    if (!tray || tray.isDestroyed()) return

    if (tooltip !== this.tooltip) {
      tray.setToolTip(tooltip)
      this.tooltip = tooltip
    }

    const signature = `${snapshot.phase}:${snapshot.status}`
    if (signature !== this.menuSignature) {
      this.menuSignature = signature
      tray.setContextMenu(this.buildMenu(snapshot))
    }
  }

  destroy(): void {
    if (this.tray && !this.tray.isDestroyed()) this.tray.destroy()
    this.tray = null
  }

  private buildMenu(snapshot: AppSnapshot): Menu {
    const headline = trayStatusLabel(snapshot.phase, snapshot.status)
    const toggleLabel =
      snapshot.status === 'running'
        ? '暂停计时'
        : snapshot.status === 'paused'
          ? '继续计时'
          : '开始计时'

    return Menu.buildFromTemplate([
      { label: `番茄钟 · ${headline}`, enabled: false },
      { type: 'separator' },
      { label: toggleLabel, click: () => this.callbacks.onToggle() },
      {
        label: '重置本轮',
        enabled: snapshot.status !== 'idle',
        click: () => this.callbacks.onReset(),
      },
      { label: '跳过本轮', click: () => this.callbacks.onSkip() },
      { type: 'separator' },
      { label: '打开番茄钟', click: () => this.callbacks.onShow() },
      { label: '退出番茄钟', click: () => this.callbacks.onQuit() },
    ])
  }
}

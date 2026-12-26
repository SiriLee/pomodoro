import { Notification } from 'electron'
import { buildPhaseCompletionCopy } from '../shared/notification-copy'
import type { DailyStats, TimerCompletionEvent } from '../shared/types'

// Keep references until each notification closes so click handlers are not lost to GC.
const activeNotifications = new Set<Notification>()

function showNotification(
  options: Electron.NotificationConstructorOptions,
  onClick: () => void,
): void {
  if (!Notification.isSupported()) return

  const notification = new Notification(options)
  activeNotifications.add(notification)
  notification.on('click', () => {
    activeNotifications.delete(notification)
    onClick()
  })
  notification.on('close', () => activeNotifications.delete(notification))
  notification.on('failed', () => activeNotifications.delete(notification))
  notification.show()
}

export function showPhaseCompleteNotification(
  event: TimerCompletionEvent,
  stats: DailyStats,
  iconPath: string,
  onClick: () => void,
): void {
  const copy = buildPhaseCompletionCopy(event, stats)
  showNotification(
    {
      title: copy.title,
      body: copy.body,
      icon: iconPath,
      silent: true,
    },
    onClick,
  )
}
export function showUpdateReadyNotification(
  version: string,
  iconPath: string,
  onClick: () => void,
): void {
  showNotification(
    {
      title: '新版本已就绪',
      body: `v${version} 已下载完成，重启番茄钟后会自动安装。`,
      icon: iconPath,
      silent: true,
    },
    onClick,
  )
}

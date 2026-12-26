import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState, UpdateUnavailableReason } from '../shared/updates'
import { UpdateController } from './update-controller'
import type { UpdateBackend } from './update-controller'

/**
 * electron-updater only supports NSIS installs. The portable build runs from a
 * temporary extracted directory and must keep using GitHub Releases manually, and
 * unpackaged development runs have no app-update.yml at all.
 */
export function resolveUnavailableReason(): UpdateUnavailableReason | null {
  if (!app.isPackaged) return 'development'
  if (process.platform !== 'win32') return 'platform'
  if (process.env.PORTABLE_EXECUTABLE_FILE) return 'portable'
  return null
}

function createElectronBackend(): UpdateBackend {
  return {
    configure() {
      autoUpdater.autoDownload = true
      autoUpdater.autoInstallOnAppQuit = true
      autoUpdater.allowPrerelease = false
    },
    onCheckingForUpdate(listener) {
      autoUpdater.on('checking-for-update', listener)
    },
    onUpdateAvailable(listener) {
      autoUpdater.on('update-available', (info) => listener(info.version))
    },
    onUpdateNotAvailable(listener) {
      autoUpdater.on('update-not-available', () => listener())
    },
    onDownloadProgress(listener) {
      autoUpdater.on('download-progress', (progress) => listener(progress.percent))
    },
    onUpdateDownloaded(listener) {
      autoUpdater.on('update-downloaded', (info) => listener(info.version))
    },
    onError(listener) {
      autoUpdater.on('error', (error) => listener(error))
    },
    async checkForUpdates() {
      await autoUpdater.checkForUpdates()
    },
    quitAndInstall() {
      // Silent NSIS install, then relaunch the app so the user returns to the timer.
      autoUpdater.quitAndInstall(true, true)
    },
  }
}

export interface AppUpdaterOptions {
  currentVersion: string
  onStateChanged: (state: UpdateState) => void
  onUpdateDownloaded?: (version: string) => void
}

export function createAppUpdater(options: AppUpdaterOptions): UpdateController {
  return new UpdateController({
    currentVersion: options.currentVersion,
    unavailableReason: resolveUnavailableReason(),
    backend: createElectronBackend(),
    onStateChanged: options.onStateChanged,
    onUpdateDownloaded: options.onUpdateDownloaded,
  })
}

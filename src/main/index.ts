import { BrowserWindow, Menu, app, ipcMain, screen } from 'electron'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { formatRemaining } from '../shared/format'
import { IPC } from '../shared/ipc'
import { phaseStatusLabel, trayStatusLabel } from '../shared/labels'
import type { AppSnapshot, Settings, TimerCompletionEvent, WindowMode } from '../shared/types'
import type { UpdateState } from '../shared/updates'
import { isTimerPhase } from '../shared/types'
import {
  showPhaseCompleteNotification,
  showTrayHintNotification,
  showUpdateReadyNotification,
} from './notifications'
import { AppStore } from './store'
import { TimerEngine } from './timer-engine'
import { AppTray } from './tray'
import { createAppUpdater } from './updater'
import type { UpdateController } from './update-controller'
import { clampWindowBounds, miniBoundsFor } from './window-bounds'
import type { WindowBounds } from './window-bounds'

const APP_ID = 'com.slev.pomodoro'
const WINDOW_TITLE = '番茄钟'
const WINDOW_WIDTH = 420
const WINDOW_HEIGHT = 660
const RUNNING_TICK_MS = 100
const IDLE_TICK_MS = 30_000
const START_HIDDEN = process.argv.includes('--hidden')

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Isolated profiles let local development and end-to-end tests avoid touching real data.
// Packaged builds always use the standard per-user application data directory.
if (!app.isPackaged && process.env.POMODORO_USER_DATA_DIR) {
  const dataDirectory = resolve(process.env.POMODORO_USER_DATA_DIR)
  mkdirSync(dataDirectory, { recursive: true })
  app.setPath('userData', dataDirectory)
}

interface Runtime {
  store: AppStore
  engine: TimerEngine
  tray: AppTray | null
  updater: UpdateController
}

let runtime: Runtime | null = null
let mainWindow: BrowserWindow | null = null
let loopHandle: NodeJS.Timeout | null = null
let isQuitting = false
let hasShownTrayHint = false
let lastWindowTitle = ''
let windowMode: WindowMode = 'full'
let fullWindowBounds: WindowBounds | null = null

function getRuntime(): Runtime {
  if (!runtime) throw new Error('Pomodoro runtime is not ready')
  return runtime
}

function resourcePath(fileName: string): string {
  // Packaged builds keep icons outside app.asar via electron-builder's extraResources.
  const resourcesDirectory = app.isPackaged
    ? join(process.resourcesPath, 'resources')
    : join(app.getAppPath(), 'resources')
  return join(resourcesDirectory, fileName)
}

function sendUpdateState(state: UpdateState): void {
  const win = mainWindow
  if (win && !win.isDestroyed()) {
    win.webContents.send(IPC.UpdateStateChanged, state)
  }
}

function windowIconPath(): string {
  return resourcePath(process.platform === 'win32' ? 'icon.ico' : 'icon.png')
}

function showMainWindow(): void {
  const win = mainWindow
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  if (!win.isVisible()) win.show()
  win.focus()
}

/**
 * Applies a programmatic size change even though the window is not user-resizable.
 * Some platforms ignore setBounds on non-resizable windows, so it is toggled briefly.
 */
function applyWindowBounds(win: BrowserWindow, bounds: WindowBounds): void {
  win.setResizable(true)
  win.setBounds(bounds)
  win.setResizable(false)
}

/**
 * Switches between the full timer screen and the compact floating bar while keeping the
 * same window, renderer state and always-on-top preference. The full bounds are restored
 * (clamped to the display that still exists) when leaving compact mode.
 */
function setMiniMode(enabled: boolean): void {
  const win = mainWindow
  if (!win || win.isDestroyed()) return

  const nextMode: WindowMode = enabled ? 'mini' : 'full'
  if (nextMode === windowMode) return

  const currentBounds = win.getBounds()
  if (nextMode === 'mini') {
    fullWindowBounds = currentBounds
    windowMode = 'mini'
    const workArea = screen.getDisplayMatching(currentBounds).workArea
    applyWindowBounds(win, miniBoundsFor(currentBounds, workArea))
    win.setAlwaysOnTop(true, 'floating')
  } else {
    const target = fullWindowBounds ?? {
      ...currentBounds,
      width: WINDOW_WIDTH,
      height: WINDOW_HEIGHT,
    }
    windowMode = 'full'
    applyWindowBounds(win, clampWindowBounds(target, screen.getDisplayMatching(target).workArea))
    fullWindowBounds = null
    win.setAlwaysOnTop(getRuntime().store.getSettings().alwaysOnTop)
  }

  refresh()
}

function buildSnapshot(now: number): AppSnapshot {
  const { store, engine } = getRuntime()
  return {
    ...engine.getSnapshot(now),
    settings: store.getSettings(),
    stats: store.getStats(now),
    appVersion: app.getVersion(),
    windowMode,
  }
}

function renderSnapshot(snapshot: AppSnapshot): void {
  const { tray } = getRuntime()
  const timeLabel = formatRemaining(snapshot.remainingMs)

  const win = mainWindow
  if (win && !win.isDestroyed()) {
    win.webContents.send(IPC.StateChanged, snapshot)

    const title = `${phaseStatusLabel(snapshot.phase, snapshot.status)} · ${timeLabel} · ${WINDOW_TITLE}`
    if (title !== lastWindowTitle) {
      win.setTitle(title)
      lastWindowTitle = title
    }
  }

  tray?.update(snapshot, `${trayStatusLabel(snapshot.phase, snapshot.status)} · ${timeLabel}`)
}

function scheduleNextTick(): void {
  if (loopHandle) {
    clearTimeout(loopHandle)
    loopHandle = null
  }
  if (isQuitting) return

  const delay = runtime?.engine.isRunning ? RUNNING_TICK_MS : IDLE_TICK_MS
  loopHandle = setTimeout(() => {
    loopHandle = null
    refresh()
  }, delay)
}

function recordCompletion(completion: TimerCompletionEvent, now: number): void {
  if (completion.completedPhase !== 'focus') return
  getRuntime().store.recordFocusCompletion(completion.completedDurationMs / 60_000, now)
}

function announceCompletion(completion: TimerCompletionEvent, snapshot: AppSnapshot): void {
  const win = mainWindow
  if (win && !win.isDestroyed()) {
    win.webContents.send(IPC.PhaseCompleted, completion)
  }

  if (snapshot.settings.notificationsEnabled) {
    showPhaseCompleteNotification(
      completion,
      snapshot.stats,
      resourcePath('icon.png'),
      showMainWindow,
    )
  }
}

/**
 * Single place that advances the clock, updates statistics, pushes state to the UI/tray
 * and schedules the next wake-up. Called after every command and by the timer loop.
 */
function refresh(): void {
  const rt = runtime
  if (!rt || isQuitting) return

  const now = Date.now()
  const completion = rt.engine.tick(now)
  if (completion) recordCompletion(completion, now)

  const snapshot = buildSnapshot(now)
  renderSnapshot(snapshot)
  if (completion) announceCompletion(completion, snapshot)

  scheduleNextTick()
}

function runEngineCommand(command: (engine: TimerEngine, now: number) => void): void {
  const rt = runtime
  if (!rt) return
  command(rt.engine, Date.now())
  refresh()
}

function applyAutoLaunch(enabled: boolean): void {
  if (process.platform !== 'win32' || !app.isPackaged) return

  try {
    // electron-builder's portable target exposes the real launcher path here; using the
    // temporary extracted executable would break the startup entry.
    const launchPath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: launchPath,
      args: ['--hidden'],
    })
  } catch (error) {
    console.error('Failed to update the launch-at-login setting', error)
  }
}

function applySettingsSideEffects(previous: Settings | null, next: Settings): void {
  const win = mainWindow
  if (win && !win.isDestroyed() && (!previous || previous.alwaysOnTop !== next.alwaysOnTop)) {
    win.setAlwaysOnTop(windowMode === 'mini' ? true : next.alwaysOnTop)
  }

  if (!previous || previous.launchAtLogin !== next.launchAtLogin) {
    applyAutoLaunch(next.launchAtLogin)
  }
}

function showTrayHintOnce(): void {
  if (hasShownTrayHint) return
  hasShownTrayHint = true

  const rt = runtime
  if (!rt || !rt.store.getSettings().notificationsEnabled) return
  showTrayHintNotification(resourcePath('icon.png'), showMainWindow)
}

function createTray(): AppTray {
  const tray = new AppTray({
    onToggle: () => runEngineCommand((engine, now) => engine.toggle(now)),
    onReset: () => runEngineCommand((engine) => engine.reset()),
    onSkip: () => runEngineCommand((engine) => engine.skip()),
    onShow: showMainWindow,
    onQuit: requestQuit,
  })
  tray.create(resourcePath(process.platform === 'win32' ? 'tray.ico' : 'tray.png'))
  return tray
}

async function createWindow(): Promise<BrowserWindow> {
  const { alwaysOnTop } = getRuntime().store.getSettings()
  const devServerUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined

  const win = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    useContentSize: true,
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    roundedCorners: true,
    title: WINDOW_TITLE,
    icon: windowIconPath(),
    backgroundColor: '#F4F1EA',
    alwaysOnTop,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })

  mainWindow = win
  lastWindowTitle = ''
  windowMode = 'full'
  fullWindowBounds = null

  win.once('ready-to-show', () => {
    if (!START_HIDDEN) win.show()
  })

  win.on('close', (event) => {
    const rt = runtime
    const canHide =
      rt !== null && rt.store.getSettings().minimizeToTray && rt.tray?.isAvailable === true
    if (isQuitting || !canHide) return

    event.preventDefault()
    win.hide()
    showTrayHintOnce()
  })

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
    lastWindowTitle = ''
    windowMode = 'full'
    fullWindowBounds = null
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())
  win.webContents.on('will-navigate', (event, url) => {
    if (!devServerUrl || !url.startsWith(devServerUrl)) event.preventDefault()
  })

  if (devServerUrl) await win.loadURL(devServerUrl)
  else await win.loadFile(join(__dirname, '../renderer/index.html'))

  return win
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC.GetSnapshot, () => buildSnapshot(Date.now()))

  ipcMain.handle(IPC.TimerStart, () => {
    runEngineCommand((engine, now) => engine.start(now))
  })
  ipcMain.handle(IPC.TimerPause, () => {
    runEngineCommand((engine, now) => engine.pause(now))
  })
  ipcMain.handle(IPC.TimerToggle, () => {
    runEngineCommand((engine, now) => engine.toggle(now))
  })
  ipcMain.handle(IPC.TimerReset, () => {
    runEngineCommand((engine) => engine.reset())
  })
  ipcMain.handle(IPC.TimerSkip, () => {
    runEngineCommand((engine) => engine.skip())
  })
  ipcMain.handle(IPC.TimerSetPhase, (_event, phase: unknown) => {
    if (!isTimerPhase(phase)) return
    runEngineCommand((engine) => {
      engine.setPhase(phase)
    })
  })

  ipcMain.handle(IPC.UpdateSettings, (_event, patch: unknown) => {
    const rt = getRuntime()
    const previous = rt.store.getSettings()
    const next = rt.store.updateSettings(patch)
    rt.engine.updateSettings(next)
    applySettingsSideEffects(previous, next)
    refresh()
    return next
  })

  ipcMain.handle(IPC.ResetSettings, () => {
    const rt = getRuntime()
    const previous = rt.store.getSettings()
    const next = rt.store.resetSettings()
    rt.engine.updateSettings(next)
    applySettingsSideEffects(previous, next)
    refresh()
    return next
  })

  ipcMain.handle(IPC.WindowMinimize, () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize()
  })
  ipcMain.handle(IPC.WindowClose, () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close()
  })
  ipcMain.handle(IPC.WindowSetMini, (_event, enabled: unknown) => {
    if (typeof enabled !== 'boolean') return
    setMiniMode(enabled)
  })

  ipcMain.handle(IPC.UpdateGetState, () => getRuntime().updater.getState())
  ipcMain.handle(IPC.UpdateCheck, async () => {
    await getRuntime().updater.check()
  })
  ipcMain.handle(IPC.UpdateInstall, () => {
    getRuntime().updater.install()
  })
}

function requestQuit(): void {
  isQuitting = true
  if (loopHandle) {
    clearTimeout(loopHandle)
    loopHandle = null
  }
  app.quit()
}

async function start(): Promise<void> {
  await app.whenReady()
  if (process.platform === 'win32') app.setAppUserModelId(APP_ID)
  Menu.setApplicationMenu(null)

  const store = new AppStore(join(app.getPath('userData'), 'pomodoro-data.json'))
  const engine = new TimerEngine(store.getSettings())
  const updater = createAppUpdater({
    currentVersion: app.getVersion(),
    onStateChanged: sendUpdateState,
    onUpdateDownloaded: (version) => {
      if (store.getSettings().notificationsEnabled) {
        showUpdateReadyNotification(version, resourcePath('icon.png'), showMainWindow)
      }
    },
  })
  runtime = { store, engine, tray: null, updater }

  registerIpcHandlers()
  await createWindow()
  runtime.tray = createTray()
  applyAutoLaunch(store.getSettings().launchAtLogin)

  // Without a tray there is no way to restore a startup-hidden window, so show it.
  if (START_HIDDEN && !runtime.tray.isAvailable) showMainWindow()

  refresh()
  updater.start()
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (app.isReady()) showMainWindow()
  })

  app.on('before-quit', () => {
    isQuitting = true
    runtime?.updater.stop()
    if (loopHandle) {
      clearTimeout(loopHandle)
      loopHandle = null
    }
    runtime?.tray?.destroy()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  void app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      console.error('Failed to start Pomodoro', error)
      app.exit(1)
    })
}

export { APP_ID }

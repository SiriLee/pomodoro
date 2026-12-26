import {
  canInstallUpdate,
  canStartUpdateCheck,
  clampUpdatePercent,
  createUpdateState,
} from '../shared/updates'
import type { UpdateState, UpdateUnavailableReason } from '../shared/updates'

/**
 * The subset of electron-updater this app relies on. Keeping it behind an interface
 * lets the state machine be tested without Electron or network access.
 */
export interface UpdateBackend {
  configure(): void
  onCheckingForUpdate(listener: () => void): void
  onUpdateAvailable(listener: (version: string) => void): void
  onUpdateNotAvailable(listener: () => void): void
  onDownloadProgress(listener: (percent: number) => void): void
  onUpdateDownloaded(listener: (version: string) => void): void
  onError(listener: (error: unknown) => void): void
  checkForUpdates(): Promise<void>
  quitAndInstall(): void
}

export interface UpdateControllerOptions {
  currentVersion: string
  unavailableReason: UpdateUnavailableReason | null
  backend: UpdateBackend
  onStateChanged?: (state: UpdateState) => void
  onUpdateDownloaded?: (version: string) => void
  /** Delay before the automatic check after startup. */
  startupDelayMs?: number
  /** Period between background re-checks while the app stays open; 0 disables it. */
  recheckIntervalMs?: number
}

const DEFAULT_STARTUP_DELAY_MS = 8_000
const DEFAULT_RECHECK_INTERVAL_MS = 4 * 60 * 60 * 1000

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * Owns the update lifecycle: check quietly after launch, let electron-updater download
 * in the background, then expose a ready state the user can install from the UI (or
 * automatically on the next quit).
 */
export class UpdateController {
  private state: UpdateState
  private started = false
  private wired = false
  private checking = false
  private startupTimer: ReturnType<typeof setTimeout> | null = null
  private recheckTimer: ReturnType<typeof setInterval> | null = null

  constructor(private readonly options: UpdateControllerOptions) {
    this.state = createUpdateState(options.currentVersion, options.unavailableReason)
  }

  getState(): UpdateState {
    return this.state
  }

  start(): void {
    if (this.started || this.state.status === 'disabled') return
    this.started = true
    this.options.backend.configure()
    this.wireBackend()

    this.startupTimer = setTimeout(() => {
      this.startupTimer = null
      void this.check()
    }, this.options.startupDelayMs ?? DEFAULT_STARTUP_DELAY_MS)

    const recheckIntervalMs = this.options.recheckIntervalMs ?? DEFAULT_RECHECK_INTERVAL_MS
    if (recheckIntervalMs > 0) {
      this.recheckTimer = setInterval(() => {
        if (canStartUpdateCheck(this.state)) void this.check()
      }, recheckIntervalMs)
    }
  }

  stop(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer)
      this.startupTimer = null
    }
    if (this.recheckTimer) {
      clearInterval(this.recheckTimer)
      this.recheckTimer = null
    }
  }

  async check(): Promise<void> {
    if (this.state.status === 'disabled' || this.checking) return
    if (!canStartUpdateCheck(this.state)) return

    // A manual check already covers the pending startup check.
    if (this.startupTimer) {
      clearTimeout(this.startupTimer)
      this.startupTimer = null
    }

    this.checking = true
    try {
      await this.options.backend.checkForUpdates()
    } catch (error) {
      // electron-updater usually emits an 'error' event too; only fill the gap when it
      // did not, so the UI never stays stuck on "checking".
      if (this.state.status !== 'error') {
        this.setState({ status: 'error', percent: null, message: errorMessage(error) })
      }
    } finally {
      this.checking = false
    }
  }

  install(): void {
    if (!canInstallUpdate(this.state)) return
    this.options.backend.quitAndInstall()
  }

  private wireBackend(): void {
    if (this.wired) return
    this.wired = true
    const backend = this.options.backend

    backend.onCheckingForUpdate(() => {
      if (!canStartUpdateCheck(this.state)) return
      this.setState({ status: 'checking', version: null, percent: null, message: null })
    })

    backend.onUpdateAvailable((version) => {
      this.setState({ status: 'available', version, percent: 0, message: null })
    })

    backend.onDownloadProgress((percent) => {
      if (this.state.status !== 'available' && this.state.status !== 'downloading') return
      this.setState({
        status: 'downloading',
        percent: clampUpdatePercent(percent),
        message: null,
      })
    })

    backend.onUpdateDownloaded((version) => {
      const isNewReadyUpdate = this.state.status !== 'downloaded' || this.state.version !== version
      this.setState({ status: 'downloaded', version, percent: 100, message: null })
      if (isNewReadyUpdate) this.options.onUpdateDownloaded?.(version)
    })

    backend.onUpdateNotAvailable(() => {
      if (this.state.status !== 'checking') return
      this.setState({ status: 'up-to-date', version: null, percent: null, message: null })
    })

    backend.onError((error) => {
      this.setState({ status: 'error', percent: null, message: errorMessage(error) })
    })
  }

  private setState(patch: Partial<UpdateState>): void {
    this.state = { ...this.state, ...patch }
    this.options.onStateChanged?.(this.state)
  }
}

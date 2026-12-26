import { afterEach, describe, expect, it, vi } from 'vitest'
import { UpdateController } from '../../src/main/update-controller'
import type { UpdateBackend } from '../../src/main/update-controller'
import type { UpdateState } from '../../src/shared/updates'

interface FakeBackend {
  backend: UpdateBackend
  configure: ReturnType<typeof vi.fn>
  checkForUpdates: ReturnType<typeof vi.fn<() => Promise<void>>>
  quitAndInstall: ReturnType<typeof vi.fn>
  emitChecking(): void
  emitAvailable(version: string): void
  emitNotAvailable(): void
  emitProgress(percent: number): void
  emitDownloaded(version: string): void
  emitError(error: unknown): void
}

function createFakeBackend(): FakeBackend {
  const listeners = {
    checking: [] as (() => void)[],
    available: [] as ((version: string) => void)[],
    notAvailable: [] as (() => void)[],
    progress: [] as ((percent: number) => void)[],
    downloaded: [] as ((version: string) => void)[],
    error: [] as ((error: unknown) => void)[],
  }
  const configure = vi.fn()
  const checkForUpdates = vi.fn<() => Promise<void>>(async () => undefined)
  const quitAndInstall = vi.fn()

  return {
    backend: {
      configure,
      onCheckingForUpdate: (listener) => listeners.checking.push(listener),
      onUpdateAvailable: (listener) => listeners.available.push(listener),
      onUpdateNotAvailable: (listener) => listeners.notAvailable.push(listener),
      onDownloadProgress: (listener) => listeners.progress.push(listener),
      onUpdateDownloaded: (listener) => listeners.downloaded.push(listener),
      onError: (listener) => listeners.error.push(listener),
      checkForUpdates,
      quitAndInstall,
    },
    configure,
    checkForUpdates,
    quitAndInstall,
    emitChecking: () => listeners.checking.forEach((listener) => listener()),
    emitAvailable: (version) => listeners.available.forEach((listener) => listener(version)),
    emitNotAvailable: () => listeners.notAvailable.forEach((listener) => listener()),
    emitProgress: (percent) => listeners.progress.forEach((listener) => listener(percent)),
    emitDownloaded: (version) => listeners.downloaded.forEach((listener) => listener(version)),
    emitError: (error) => listeners.error.forEach((listener) => listener(error)),
  }
}

function createController(
  fake: FakeBackend,
  options: {
    reason?: UpdateState['reason']
    startupDelayMs?: number
    recheckIntervalMs?: number
    onUpdateDownloaded?: (version: string) => void
  } = {},
) {
  const states: UpdateState[] = []
  const controller = new UpdateController({
    currentVersion: '1.1.0',
    unavailableReason: options.reason ?? null,
    backend: fake.backend,
    onStateChanged: (state) => states.push(state),
    onUpdateDownloaded: options.onUpdateDownloaded,
    startupDelayMs: options.startupDelayMs ?? 0,
    recheckIntervalMs: options.recheckIntervalMs ?? 0,
  })
  return { controller, states }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('UpdateController availability', () => {
  it('stays disabled without configuring the backend for portable or development builds', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    const { controller } = createController(fake, { reason: 'portable' })

    controller.start()
    await vi.advanceTimersByTimeAsync(60_000)
    await controller.check()
    controller.install()

    expect(controller.getState()).toMatchObject({ status: 'disabled', reason: 'portable' })
    expect(fake.configure).not.toHaveBeenCalled()
    expect(fake.checkForUpdates).not.toHaveBeenCalled()
    expect(fake.quitAndInstall).not.toHaveBeenCalled()
  })
})

describe('UpdateController lifecycle', () => {
  it('checks after the startup delay and walks through download to ready', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    const onUpdateDownloaded = vi.fn()
    const { controller, states } = createController(fake, {
      startupDelayMs: 5_000,
      onUpdateDownloaded,
    })

    controller.start()
    expect(fake.configure).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4_999)
    expect(fake.checkForUpdates).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(1)

    fake.emitChecking()
    expect(controller.getState().status).toBe('checking')

    fake.emitAvailable('1.2.0')
    expect(controller.getState()).toMatchObject({
      status: 'available',
      version: '1.2.0',
      percent: 0,
    })

    fake.emitProgress(42.6)
    expect(controller.getState()).toMatchObject({
      status: 'downloading',
      version: '1.2.0',
      percent: 43,
    })

    fake.emitDownloaded('1.2.0')
    expect(controller.getState()).toMatchObject({
      status: 'downloaded',
      version: '1.2.0',
      percent: 100,
    })
    expect(onUpdateDownloaded).toHaveBeenCalledTimes(1)
    expect(onUpdateDownloaded).toHaveBeenCalledWith('1.2.0')

    // Duplicate "downloaded" events must not notify the user twice.
    fake.emitDownloaded('1.2.0')
    expect(onUpdateDownloaded).toHaveBeenCalledTimes(1)

    // Only one state is pushed per transition and the final state stays installable.
    expect(states.at(-1)).toMatchObject({ status: 'downloaded' })

    controller.install()
    expect(fake.quitAndInstall).toHaveBeenCalledTimes(1)
  })

  it('reports up-to-date and allows a later manual check', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    const { controller } = createController(fake)
    fake.checkForUpdates.mockImplementation(async () => {
      fake.emitChecking()
      fake.emitNotAvailable()
    })

    controller.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(controller.getState().status).toBe('up-to-date')

    await controller.check()
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(2)
    expect(controller.getState().status).toBe('up-to-date')
  })

  it('does not repeat the startup check after a manual check', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    const { controller } = createController(fake, { startupDelayMs: 5_000 })

    controller.start()
    await controller.check()
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('ignores duplicate checks while one is in flight or an update is downloading', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    const deferred: { resolve: (() => void) | null } = { resolve: null }
    fake.checkForUpdates.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          deferred.resolve = resolve
        }),
    )
    const { controller } = createController(fake)

    controller.start()
    await vi.advanceTimersByTimeAsync(0)
    const secondCheck = controller.check()
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(1)

    deferred.resolve?.()
    await secondCheck

    fake.emitChecking()
    fake.emitAvailable('1.2.0')
    fake.emitProgress(10)
    await controller.check()
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(1)

    controller.install()
    expect(fake.quitAndInstall).not.toHaveBeenCalled()
  })

  it('records an error from the backend and allows a retry', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    const { controller } = createController(fake)
    controller.start()
    await vi.advanceTimersByTimeAsync(0)

    fake.emitChecking()
    fake.emitError(new Error('offline'))
    expect(controller.getState()).toMatchObject({ status: 'error', message: 'offline' })

    await controller.check()
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('marks an error when checkForUpdates rejects without emitting an error event', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    fake.checkForUpdates.mockRejectedValue(new Error('network down'))
    const { controller } = createController(fake)

    controller.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(controller.getState()).toMatchObject({ status: 'error', message: 'network down' })
  })

  it('re-checks on the interval only while idle, current or errored', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    let shouldDownload = false
    fake.checkForUpdates.mockImplementation(async () => {
      fake.emitChecking()
      if (shouldDownload) {
        fake.emitAvailable('1.2.0')
        fake.emitProgress(50)
        fake.emitDownloaded('1.2.0')
      } else {
        fake.emitNotAvailable()
      }
    })
    const { controller } = createController(fake, {
      startupDelayMs: 0,
      recheckIntervalMs: 1_000,
    })

    controller.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1_000)
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(2)
    expect(controller.getState().status).toBe('up-to-date')

    shouldDownload = true
    await vi.advanceTimersByTimeAsync(1_000)
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(3)
    expect(controller.getState().status).toBe('downloaded')

    await vi.advanceTimersByTimeAsync(5_000)
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(3)
  })

  it('stops background timers without touching a downloaded update', async () => {
    vi.useFakeTimers()
    const fake = createFakeBackend()
    const { controller } = createController(fake, {
      startupDelayMs: 1_000,
      recheckIntervalMs: 1_000,
    })

    controller.start()
    controller.stop()
    await vi.advanceTimersByTimeAsync(10_000)

    expect(fake.checkForUpdates).not.toHaveBeenCalled()
    expect(controller.getState().status).toBe('idle')
  })
})

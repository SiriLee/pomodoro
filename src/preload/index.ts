import { contextBridge, ipcRenderer } from 'electron'
import type { PomodoroApi } from '../shared/api'
import { IPC } from '../shared/ipc'
import type { AppSnapshot, Settings, TimerCompletionEvent, TimerPhase } from '../shared/types'

const api: PomodoroApi = {
  getSnapshot: () => ipcRenderer.invoke(IPC.GetSnapshot),
  onStateChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: AppSnapshot) => listener(snapshot)
    ipcRenderer.on(IPC.StateChanged, handler)
    return () => ipcRenderer.removeListener(IPC.StateChanged, handler)
  },
  onPhaseCompleted: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, completion: TimerCompletionEvent) =>
      listener(completion)
    ipcRenderer.on(IPC.PhaseCompleted, handler)
    return () => ipcRenderer.removeListener(IPC.PhaseCompleted, handler)
  },
  startTimer: () => ipcRenderer.invoke(IPC.TimerStart),
  pauseTimer: () => ipcRenderer.invoke(IPC.TimerPause),
  toggleTimer: () => ipcRenderer.invoke(IPC.TimerToggle),
  resetTimer: () => ipcRenderer.invoke(IPC.TimerReset),
  skipPhase: () => ipcRenderer.invoke(IPC.TimerSkip),
  setPhase: (phase: TimerPhase) => ipcRenderer.invoke(IPC.TimerSetPhase, phase),
  updateSettings: (patch: Partial<Settings>) => ipcRenderer.invoke(IPC.UpdateSettings, patch),
  resetSettings: () => ipcRenderer.invoke(IPC.ResetSettings),
  minimizeWindow: () => ipcRenderer.invoke(IPC.WindowMinimize),
  closeWindow: () => ipcRenderer.invoke(IPC.WindowClose),
  setMiniMode: (enabled: boolean) => ipcRenderer.invoke(IPC.WindowSetMini, enabled),
}

contextBridge.exposeInMainWorld('pomodoro', api)

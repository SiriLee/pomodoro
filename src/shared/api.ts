import type { AppSnapshot, Settings, TimerCompletionEvent, TimerPhase } from './types'
import type { UpdateState } from './updates'

/** The complete, minimal surface exposed to the sandboxed renderer through preload. */
export interface PomodoroApi {
  getSnapshot(): Promise<AppSnapshot>
  onStateChanged(listener: (snapshot: AppSnapshot) => void): () => void
  onPhaseCompleted(listener: (event: TimerCompletionEvent) => void): () => void
  startTimer(): Promise<void>
  pauseTimer(): Promise<void>
  toggleTimer(): Promise<void>
  resetTimer(): Promise<void>
  skipPhase(): Promise<void>
  setPhase(phase: TimerPhase): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<Settings>
  resetSettings(): Promise<Settings>
  minimizeWindow(): Promise<void>
  closeWindow(): Promise<void>
  setMiniMode(enabled: boolean): Promise<void>
  getUpdateState(): Promise<UpdateState>
  onUpdateStateChanged(listener: (state: UpdateState) => void): () => void
  checkForUpdates(): Promise<void>
  installUpdate(): Promise<void>
}

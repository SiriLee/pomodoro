/// <reference types="vite/client" />

import type { PomodoroApi } from '../../shared/api'

declare global {
  interface Window {
    pomodoro: PomodoroApi
  }
}

export {}

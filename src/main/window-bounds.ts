export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface WorkArea {
  x: number
  y: number
  width: number
  height: number
}

/** Content size of the compact floating window, in DIP. */
export const MINI_WINDOW_SIZE = { width: 240, height: 64 } as const

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Clamps a window rectangle so it stays fully inside the given work area. The width and
 * height are reduced only when the work area itself is smaller than the window.
 */
export function clampWindowBounds(bounds: WindowBounds, workArea: WorkArea): WindowBounds {
  const width = Math.min(bounds.width, workArea.width)
  const height = Math.min(bounds.height, workArea.height)

  return {
    x: clamp(bounds.x, workArea.x, workArea.x + workArea.width - width),
    y: clamp(bounds.y, workArea.y, workArea.y + workArea.height - height),
    width,
    height,
  }
}

/**
 * Places the compact window at the full window's top-left corner when there is room,
 * otherwise nudges it inside the work area so no part is hidden off-screen.
 */
export function miniBoundsFor(current: WindowBounds, workArea: WorkArea): WindowBounds {
  return clampWindowBounds(
    {
      x: current.x,
      y: current.y,
      width: MINI_WINDOW_SIZE.width,
      height: MINI_WINDOW_SIZE.height,
    },
    workArea,
  )
}

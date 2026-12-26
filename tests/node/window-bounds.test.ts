import { describe, expect, it } from 'vitest'
import { MINI_WINDOW_SIZE, clampWindowBounds, miniBoundsFor } from '../../src/main/window-bounds'
import type { WindowBounds, WorkArea } from '../../src/main/window-bounds'

const WORK_AREA: WorkArea = { x: 0, y: 0, width: 1920, height: 1040 }
const FULL: WindowBounds = { x: 300, y: 140, width: 420, height: 660 }

describe('compact window bounds', () => {
  it('keeps the full window’s top-left corner when there is room', () => {
    const mini = miniBoundsFor(FULL, WORK_AREA)

    expect(mini).toEqual({ x: 300, y: 140, ...MINI_WINDOW_SIZE })
  })

  it('nudges the compact window inside the work area near screen edges', () => {
    const mini = miniBoundsFor({ x: 1800, y: 1000, width: 420, height: 660 }, WORK_AREA)

    expect(mini).toEqual({
      x: 1920 - MINI_WINDOW_SIZE.width,
      y: 1040 - MINI_WINDOW_SIZE.height,
      ...MINI_WINDOW_SIZE,
    })
  })

  it('moves a window from a removed display into the remaining work area', () => {
    const restored = clampWindowBounds({ x: 2500, y: 1300, width: 420, height: 660 }, WORK_AREA)

    expect(restored).toEqual({ x: 1920 - 420, y: 1040 - 660, width: 420, height: 660 })
  })

  it('clamps windows on a secondary display using that work area’s origin', () => {
    const secondary: WorkArea = { x: 1920, y: -200, width: 1280, height: 984 }
    const restored = clampWindowBounds({ x: 1500, y: -300, width: 420, height: 660 }, secondary)

    expect(restored).toEqual({ x: 1920, y: -200, width: 420, height: 660 })
  })

  it('shrinks a window only when the work area is smaller than the window', () => {
    const tiny: WorkArea = { x: 10, y: 20, width: 320, height: 200 }
    const restored = clampWindowBounds(FULL, tiny)

    expect(restored).toEqual({ x: 10, y: 20, width: 320, height: 200 })
  })
})

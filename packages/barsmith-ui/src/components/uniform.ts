import { themeVar } from '../state/themeValues'
import { canvasFamily } from './SceneCanvas'

// Shared look of the canvas and chart pieces: colours by meaning, one arrow, theme radius, fonts, dash patterns.
// Colours are returned as var(--x) strings: canvas painters pass them through cssColor, HTML takes them as is.

export type SideName = 'BUY' | 'SELL'

/** Buy = accent, sell = down. */
export const sideColor = (s: SideName): string =>
  s === 'BUY' ? 'var(--color-accent)' : 'var(--color-down)'

/** Profit = up, loss = down. */
export const pnlColor = (n: number): string => (n >= 0 ? 'var(--color-up)' : 'var(--color-down)')

/** Dash patterns of canvas lines. */
export const DASH = {
  trade: [6, 3] as number[],
  link: [4, 4] as number[],
  level: [10, 3, 2, 3] as number[]
}

/** Corner radius in px of the app theme (--radius-md by default); canvas painters use it instead of fixed numbers. */
export function themeRadius(name = '--radius-md', fallback = 6): number {
  const v = themeVar(name)
  const n = parseFloat(v)
  if (!Number.isFinite(n)) return fallback
  return v.endsWith('rem') ? n * 16 : n
}

/** Canvas font shorthand with the app font stack. */
export const canvasFont = (weight: number | 'bold' | 'normal', size: number): string =>
  weight + ' ' + size + 'px ' + canvasFamily()

/** THE order / trade arrow: open chevron with a shaft, tip at (x, y), pointing away from the candle (dir 1 = down, -1 = up). */
export function paintArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: number,
  color: string
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x - 5, y + 5 * dir)
  ctx.lineTo(x, y)
  ctx.lineTo(x + 5, y + 5 * dir)
  ctx.moveTo(x, y)
  ctx.lineTo(x, y + 13 * dir)
  ctx.stroke()
  ctx.restore()
}

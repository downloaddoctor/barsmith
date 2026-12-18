import { useCallback } from 'react'
import { createProjection } from '@barsmith/chart-engine'
import type { Bar, Viewport } from '@barsmith/chart-engine'
import type { TradeUi } from '../state/store'
import { cssColor, useScenePaint } from './SceneCanvas'
import type { ScenePainter } from './SceneCanvas'

interface TradeOverlayProps {
  bars: Bar[]
  viewport: Viewport
  trades: TradeUi[]
  offset: number
}

const LONG = 'var(--color-accent)'
const SHORT = 'var(--color-down)'
const CLOSE = 'var(--color-orange)'

/** Strategy trades: arrow + label (title, qty, P&L) on both entry and exit, dashed link between them. */
export function TradeOverlay({ bars, viewport, trades, offset }: TradeOverlayProps) {
  const paint = useCallback<ScenePainter>(
    (ctx, width, height) => {
      const proj = createProjection(width, height, viewport)
      const inView = (b: Bar | undefined): b is Bar =>
        !!b && b.time >= viewport.left && b.time <= viewport.right
      ctx.font = '11px ' + getComputedStyle(ctx.canvas).fontFamily
      ctx.textAlign = 'center'

      const mark = (t: TradeUi, x: number, y: number, up: boolean, color: string) => {
        const dir = up ? 1 : -1
        ctx.fillStyle = cssColor(ctx, color)
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + 6, y + 8 * dir)
        ctx.lineTo(x + 2.5, y + 8 * dir)
        ctx.lineTo(x + 2.5, y + 17 * dir)
        ctx.lineTo(x - 2.5, y + 17 * dir)
        ctx.lineTo(x - 2.5, y + 8 * dir)
        ctx.lineTo(x - 6, y + 8 * dir)
        ctx.closePath()
        ctx.fill()
        const pnl = (t.pnl >= 0 ? '+' : '') + t.pnl.toFixed(2)
        const lines = [
          t.id || (t.dir > 0 ? 'Long' : 'Short'),
          'Qty ' + String(Math.round(t.qty * 100) / 100),
          pnl
        ]
        // below the arrow for up arrows, above it for down arrows; title always nearest the arrow
        const top = up ? y + 30 : y - 46
        const ordered = up ? lines : [...lines].reverse()
        ordered.forEach((line, k) => {
          ctx.fillStyle = cssColor(
            ctx,
            line === pnl
              ? t.pnl >= 0
                ? 'var(--color-up)'
                : 'var(--color-down)'
              : 'var(--color-fg)'
          )
          ctx.fillText(line, x, top + k * 12)
        })
      }

      // links first so arrows and text sit on top of them
      ctx.setLineDash([4, 4])
      ctx.globalAlpha = 0.8
      ctx.lineWidth = 1
      for (const t of trades) {
        const eb = bars[offset + t.entryBar]
        const xb = bars[offset + t.exitBar]
        if (t.open || !(inView(eb) || inView(xb))) continue
        ctx.strokeStyle = cssColor(ctx, t.pnl >= 0 ? 'var(--color-up)' : 'var(--color-down)')
        ctx.beginPath()
        ctx.moveTo(eb ? proj.x(eb.time) : 0, proj.y(t.entryPrice))
        ctx.lineTo(xb ? proj.x(xb.time) : 0, proj.y(t.exitPrice))
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.globalAlpha = 1

      for (const t of trades) {
        const long = t.dir > 0
        const eb = bars[offset + t.entryBar]
        const xb = bars[offset + t.exitBar]
        // long entry = buy arrow under the low; short entry = sell arrow over the high
        if (inView(eb))
          mark(
            t,
            proj.x(eb.time),
            proj.y(long ? eb.low : eb.high) + (long ? 8 : -8),
            long,
            long ? LONG : SHORT
          )
        // closing a long sells (arrow down over the high); closing a short buys (arrow up under the low)
        if (!t.open && inView(xb))
          mark(t, proj.x(xb.time), proj.y(long ? xb.high : xb.low) + (long ? -8 : 8), !long, CLOSE)
      }
    },
    [bars, viewport, trades, offset]
  )
  useScenePaint(3, paint)
  return null
}

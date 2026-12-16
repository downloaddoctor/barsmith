import { useCallback, useMemo } from 'react'
import { adjustOrders, useSplitsFor } from '../trading/splits'
import { createProjection } from '@barsmith/chart-engine'
import type { Bar, Viewport } from '@barsmith/chart-engine'
import { symKey } from '../trading/orders'
import { useOrders } from '../trading/ordersStore'
import { useTrading } from '../trading/trading'
import { instrumentKey } from '@barsmith/data-adapters'
import { useFills } from '../trading/fills'
import { cssColor, useScenePaint } from './SceneCanvas'
import type { ScenePainter } from './SceneCanvas'

interface OrdersOverlayProps {
  bars: Bar[]
  viewport: Viewport
  symbol: string
}

const rtOf = (b: Bar) => b.rt ?? b.time
const NO_MARKS: { sym: string; side: 'BUY' | 'SELL'; time: number }[] = []

// last bar whose wall-clock time is <= t
function barAt(bars: Bar[], t: number): number {
  let lo = 0
  let hi = bars.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (rtOf(bars[m]) <= t) lo = m + 1
    else hi = m
  }
  return lo - 1
}

/** Imported and live broker orders of the open symbol: green arrow under the low for buys, red over the high for sells. */
export function OrdersOverlay({ bars, viewport, symbol }: OrdersOverlayProps) {
  const live = useFills(symbol)
  const raw = useOrders((s) => s.orders)
  const marks = useTrading((s) => (s.mode === 'paper' ? (s.paper.marks ?? NO_MARKS) : NO_MARKS))
  const splits = useSplitsFor([symKey(symbol.slice(symbol.indexOf(':') + 1))])
  // imported orders carry a bare symbol, live executions an instrument id
  const orders = useMemo(() => {
    const key = symKey(symbol.slice(symbol.indexOf(':') + 1))
    const id = instrumentKey(symbol)
    return [
      ...adjustOrders(raw, splits).filter((o) => o.sym === key),
      ...live.filter((o) => instrumentKey(o.sym) === id)
    ]
  }, [raw, splits, live, symbol])
  const paint = useCallback<ScenePainter>(
    (ctx, width, height) => {
      const n = bars.length
      if (n < 2) return
      // paper executions: arrow under (buy) or over (sell) the bar they filled on
      for (const m of marks) {
        if (m.sym !== symbol) continue
        const i = barAt(bars, m.time)
        if (i < 0) continue
        const b = bars[i]
        if (b.time < viewport.left || b.time > viewport.right) continue
        const p = createProjection(width, height, viewport)
        const dir = m.side === 'BUY' ? 1 : -1
        const x = p.x(b.time)
        const y = p.y(dir > 0 ? b.low : b.high) + dir * 8
        ctx.save()
        ctx.strokeStyle = cssColor(ctx, dir > 0 ? 'var(--c-accent)' : 'var(--c-down)')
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
      if (orders.length === 0) return
      const proj = createProjection(width, height, viewport)
      const step = rtOf(bars[n - 1]) - rtOf(bars[n - 2])
      const visible = Math.max(
        1,
        Math.round((viewport.right - viewport.left) / (bars[1].time - bars[0].time))
      )
      const cw = width / visible
      ctx.font = '10px ' + getComputedStyle(ctx.canvas).fontFamily
      ctx.textAlign = 'center'
      const stack = new Map<string, number>()
      for (const o of orders) {
        const i = barAt(bars, o.time)
        if (i < 0 || (i === n - 1 && o.time >= rtOf(bars[i]) + step)) continue
        const b = bars[i]
        if (b.time < viewport.left || b.time > viewport.right) continue
        const buy = o.side === 'BUY'
        const k = i + (buy ? 'b' : 's')
        const level = stack.get(k) ?? 0
        stack.set(k, level + 1)
        const dir = buy ? 1 : -1
        const x = proj.x(b.time)
        const y = proj.y(buy ? b.low : b.high) + dir * (8 + level * 26)
        const color = cssColor(ctx, buy ? 'var(--c-up)' : 'var(--c-down)')
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + 6, y + 9 * dir)
        ctx.lineTo(x - 6, y + 9 * dir)
        ctx.closePath()
        ctx.fill()
        if (cw >= 5) {
          const q = String(Math.round(o.qty * 100) / 100)
          ctx.fillText((buy ? 'B ' : 'S ') + q, x, y + dir * 20 + (buy ? 0 : 0))
          ctx.fillText('@' + Math.round(o.price * 100) / 100, x, y + dir * 31 - (buy ? 0 : 0))
        }
      }
    },
    [bars, viewport, symbol, orders, marks]
  )
  useScenePaint(4, paint)
  return null
}

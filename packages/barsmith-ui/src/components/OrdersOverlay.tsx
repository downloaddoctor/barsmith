import { useCallback, useMemo } from 'react'
import { adjustOrders, useSplitsFor } from '../trading/splits'
import { createProjection } from '@barsmith/chart-engine'
import type { Bar, Viewport } from '@barsmith/chart-engine'
import { symKey } from '../trading/orders'
import { useOrders } from '../trading/ordersStore'
import { openLotsOf, tradesOf } from '../trading/positions'
import { useTrading } from '../trading/trading'
import { useAdapter } from '../trading/tradingLayer'
import { instrumentKey } from '@barsmith/data-adapters'
import { useFills } from '../trading/fills'
import { canvasFamily, cssColor, useScenePaint } from './SceneCanvas'
import type { ScenePainter } from './SceneCanvas'

interface OrdersOverlayProps {
  bars: Bar[]
  viewport: Viewport
  symbol: string
}

const rtOf = (b: Bar) => b.rt ?? b.time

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

/** Imported and live broker orders of the open symbol: same arrow as the paper executions (accent under the low for buys, red over the high for sells). */
export function OrdersOverlay({ bars, viewport, symbol }: OrdersOverlayProps) {
  const live = useFills(symbol)
  const raw = useOrders((s) => s.orders)
  const adapter = useAdapter()
  const marks = useTrading((s) => adapter.marksOf(s.paper))
  const closedAll = useTrading((s) => s.paper.closed)
  const closed = adapter.kind === 'paper' ? closedAll : undefined

  const splits = useSplitsFor([symKey(symbol.slice(symbol.indexOf(':') + 1))])
  // imported orders carry a bare symbol, live executions an instrument id
  const orders0 = useMemo(() => {
    const key = symKey(symbol.slice(symbol.indexOf(':') + 1))
    const id = instrumentKey(symbol)
    return [
      ...adjustOrders(raw, splits).filter((o) => o.sym === key),
      ...live.filter((o) => instrumentKey(o.sym) === id)
    ]
  }, [raw, splits, live, symbol])
  // the candles may sit on the other side of a split than the adjusted order price: draw at the broker price when that is the one on the bar
  const orders = useMemo(
    () =>
      orders0.map((o) => {
        if (!o.orig) return o
        const i = barAt(bars, o.time)
        if (i < 0) return o
        const b = bars[i]
        const near = (v: number) => v >= b.low * 0.9 && v <= b.high * 1.1
        return !near(o.price) && near(o.orig.price) ? { ...o, price: o.orig.price } : o
      }),
    [orders0, bars]
  )
  // round trips of imported and live orders (already filtered to this symbol): each closing order paired FIFO with the lots it closes
  const brokerTrips = useMemo(
    () => tradesOf(orders).map((t) => ({ ...t, sym: symbol })),
    [orders, symbol]
  )
  const rounds = useMemo(() => [...(closed ?? []), ...brokerTrips], [closed, brokerTrips])
  // still open: the demo position, and the FIFO lots left of imported and live orders
  const paperPos = useTrading((s) =>
    adapter.kind === 'paper' ? s.paper.positions[symbol] : undefined
  )
  const opens = useMemo(() => {
    const out: { entry: number; time: number; dir: number; qty: number }[] = []
    if (paperPos)
      out.push({
        entry: paperPos.avg,
        time: paperPos.time ?? Math.floor(Date.now() / 1000),
        dir: Math.sign(paperPos.qty),
        qty: Math.abs(paperPos.qty)
      })
    for (const lots of openLotsOf(orders).values())
      for (const l of lots)
        out.push({ entry: l.price, time: l.time, dir: l.side === 'BUY' ? 1 : -1, qty: l.qty })
    return out
  }, [paperPos, orders])
  const paint = useCallback<ScenePainter>(
    (ctx, width, height) => {
      const n = bars.length
      if (n < 2) return
      const p = createProjection(width, height, viewport)
      // paper executions: arrow under (buy) or over (sell) the bar they filled on
      for (const m of marks) {
        if (m.sym !== symbol) continue
        const i = barAt(bars, m.time)
        if (i < 0) continue
        const b = bars[i]
        if (b.time < viewport.left || b.time > viewport.right) continue
        const dir = m.side === 'BUY' ? 1 : -1
        const x = p.x(b.time)
        const y = p.y(dir > 0 ? b.low : b.high) + dir * 8
        ctx.save()
        ctx.strokeStyle = cssColor(ctx, dir > 0 ? 'var(--color-accent)' : 'var(--color-down)')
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
      // finished trades (paper, imported reports, live broker history): a level line from the entry to the exit time, then a plumb line to the exit price (no diagonal)
      // open positions run to the newest candle, valued at its close
      const last = bars[n - 1]
      const running = opens.map((o) => ({
        sym: symbol,
        entry: o.entry,
        exit: last.close,
        entryTime: o.time,
        time: rtOf(last),
        pnl: (last.close - o.entry) * o.dir * o.qty
      }))
      for (const t of [...rounds, ...running]) {
        if (t.sym !== symbol || !Number.isFinite(t.entry) || !Number.isFinite(t.exit)) continue
        const ie = Math.max(0, barAt(bars, t.entryTime ?? t.time))
        const ix = Math.max(0, barAt(bars, t.time))
        const x1 = p.x(bars[ie].time)
        const x2 = p.x(bars[ix].time)
        if (x2 < 0 || x1 > width) continue
        const y1 = p.y(t.entry)
        const y2 = p.y(t.exit)
        const c = cssColor(ctx, t.pnl >= 0 ? 'var(--color-up)' : 'var(--color-down)')
        ctx.save()
        ctx.globalAlpha = 0.08
        ctx.fillStyle = c
        ctx.fillRect(x1, Math.min(y1, y2), x2 - x1, Math.abs(y2 - y1))
        ctx.globalAlpha = 1
        ctx.strokeStyle = c
        ctx.lineWidth = 1.5
        ctx.setLineDash([6, 3])
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = c
        for (const [dx, dy] of [
          [x1, y1],
          [x2, y2]
        ]) {
          ctx.beginPath()
          ctx.arc(dx, dy, 3, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
      if (orders.length === 0) return
      const proj = p
      const step = rtOf(bars[n - 1]) - rtOf(bars[n - 2])
      const visible = Math.max(
        1,
        Math.round((viewport.right - viewport.left) / (bars[1].time - bars[0].time))
      )
      const cw = width / visible
      ctx.font = '10px ' + canvasFamily(ctx)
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
        const y = proj.y(buy ? b.low : b.high) + dir * (8 + level * 38)
        const color = cssColor(ctx, buy ? 'var(--color-accent)' : 'var(--color-down)')
        ctx.fillStyle = color
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(x - 5, y + 5 * dir)
        ctx.lineTo(x, y)
        ctx.lineTo(x + 5, y + 5 * dir)
        ctx.moveTo(x, y)
        ctx.lineTo(x, y + 13 * dir)
        ctx.stroke()
        if (cw >= 5) {
          // pill label: coloured BUY/SELL tag, then qty and price on a themed chip with a coloured border
          const q = String(Math.round(o.qty * 100) / 100)
          const pr = String(Math.round(o.price * 100) / 100)
          const tag = buy ? 'BUY' : 'SELL'
          const body = cw >= 48 ? q + ' @ ' + pr : q
          const fam = canvasFamily(ctx)
          ctx.save()
          ctx.textAlign = 'left'
          ctx.textBaseline = 'middle'
          ctx.font = 'bold 10px ' + fam
          const tw = ctx.measureText(tag).width
          ctx.font = '10px ' + fam
          const bw = ctx.measureText(body).width
          const w = Math.round(tw + bw + 18)
          const h = 16
          const px = Math.round(x - w / 2)
          const py = Math.round(dir > 0 ? y + 16 : y - 16 - h)
          ctx.globalAlpha = 0.88
          ctx.fillStyle = cssColor(ctx, 'var(--color-bg)')
          ctx.beginPath()
          ctx.roundRect(px, py, w, h, 8)
          ctx.fill()
          ctx.globalAlpha = 1
          ctx.strokeStyle = color
          ctx.lineWidth = 1
          ctx.stroke()
          ctx.fillStyle = color
          ctx.font = 'bold 10px ' + fam
          ctx.fillText(tag, px + 7, py + h / 2 + 0.5)
          ctx.fillStyle = cssColor(ctx, 'var(--color-fg)')
          ctx.font = '10px ' + fam
          ctx.fillText(body, px + 11 + tw, py + h / 2 + 0.5)
          ctx.restore()
        }
      }
    },
    [bars, viewport, symbol, orders, marks, rounds, opens]
  )
  useScenePaint(4, paint)
  return null
}

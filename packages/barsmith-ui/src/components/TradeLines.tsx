import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { formatPrice } from '@barsmith/chart-engine'
import type { Viewport } from '@barsmith/chart-engine'
import { useStore } from '../state/store'
import { placePaper, useTrading, usePrice } from '../trading/trading'
import { levelError, restingType } from '../trading/paperEngine'
import type { Side } from '../trading/paperEngine'
import { tradeToast } from '../trading/tradeToasts'
import { symKey } from '../trading/orders'
import { useOrders } from '../trading/ordersStore'
import { positionsOf } from '../trading/positions'
import { adjustOrders, useSplitsFor } from '../trading/splits'
import { cssColor, useScenePaint } from './SceneCanvas'
import { useTradeSettings } from '../trading/tradeSettings'
import { local } from '../data'

type Level = 'sl' | 'tp'

interface Group {
  key: string
  side: Side
  qty: number
  label: string
  // label while the chip is dragged to this price
  labelAt?: (price: number) => string
  labelColor?: string
  price: number
  color: string
  sl?: number
  tp?: number
  // imported report position: shown as a line and chip only, no TP / SL handles
  noLevels?: boolean
  move?: (price: number) => void
  remove?: () => void
  setLevel: (k: Level, price: number | undefined) => void
}

const TP = 'var(--c-up)'
const SL = 'var(--c-orange)'
const LEVELS: Array<[Level, string, string, string]> = [
  ['tp', 'TP', TP, 'take profit'],
  ['sl', 'SL', SL, 'stop loss']
]

// chip geometry in px: left edge measured from the plot's right edge
const CHIP_X = 208
const BOX_H = 20
const TIP = 8
const GRIP = 16
const TAG_W = 42
const TAG_PATH =
  'M5 .5H30Q32 .5 33.5 2L40 8.5Q41.5 10 40 11.5L33.5 18Q32 19.5 30 19.5H5Q.5 19.5 .5 15V5Q.5 .5 5 .5Z'

interface Cell {
  text: string
  sub?: string
  // fits the text plus padding
  w: number
}

let measureCtx: CanvasRenderingContext2D | null = null
let family = ''
function textW(s: string, size = 11): number {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d')
    family = getComputedStyle(document.body).fontFamily
  }
  if (!measureCtx) return s.length * 6
  measureCtx.font = '600 ' + size + 'px ' + family
  return measureCtx.measureText(s).width
}
const cell = (text: string, sub?: string): Cell => ({
  text,
  sub,
  w: Math.ceil(textW(text) + (sub ? textW(sub, 9) + 3 : 0)) + 16
})
const sum = (cells: Cell[]) => cells.reduce((a, c) => a + c.w, 0)

// the position chip can be dragged sideways: distance of the chips' left edge from the plot's right edge, remembered
const CHIP_KEY = 'tradeChipX'
function readChipX(): number {
  return local.getNumber(CHIP_KEY, CHIP_X, (v) => v >= 60)
}

interface LevelLay {
  k: Level
  short: string
  color: string
  id: string
  level: number
  cells: Cell[]
  w: number
  title: string
}
interface HandleLay {
  k: Level
  short: string
  color: string
  name: string
  id: string
  above: boolean
}
interface GroupLay {
  g: Group
  price: number
  active: boolean
  cells: Cell[]
  w: number
  levels: LevelLay[]
  handles: HandleLay[]
}

function grip(ctx: CanvasRenderingContext2D, x: number, y: number) {
  for (const dy of [-4, 0, 4])
    for (const dx of [0, 4]) {
      ctx.beginPath()
      ctx.arc(x + dx, y + dy, 1.1, 0, Math.PI * 2)
      ctx.fill()
    }
}

// box with a pointed right end (tip) or plain rounded box; sq = square left corners
function boxPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  tip: boolean,
  sq: boolean
) {
  const t = y - BOX_H / 2
  const b = y + BOX_H / 2
  const r = sq ? 0 : 5
  ctx.beginPath()
  if (!tip) {
    ctx.roundRect(x, t, w, BOX_H, sq ? [0, 5, 5, 0] : 5)
    return
  }
  ctx.moveTo(x + r, t)
  ctx.lineTo(x + w, t)
  ctx.lineTo(x + w + TIP, y)
  ctx.lineTo(x + w, b)
  ctx.lineTo(x + r, b)
  if (r) {
    ctx.arcTo(x, b, x, b - r, r)
    ctx.lineTo(x, t + r)
    ctx.arcTo(x, t, x + r, t, r)
  } else {
    ctx.lineTo(x, b)
    ctx.lineTo(x, t)
  }
  ctx.closePath()
}

/**
 * Order / position lines, all painted on the shared scene canvas. Only small transparent divs sit on top
 * for pointer input and the app tooltip. Hover a chip or its line to drag TP or SL out of it; drag chips to
 * move them, the round button removes. Edits resting orders and positions in paper mode, and the ticket
 * draft in both modes.
 */
export function TradeLines({ viewport, symbol }: { viewport: Viewport; symbol: string }) {
  const paper = useTrading((s) => s.paper)
  const draft = useTrading((s) => s.draft)
  const mode = useTrading((s) => s.mode)
  const setDraft = useTrading((s) => s.setDraft)
  const update = useTrading((s) => s.update)
  const replaying = useStore((s) => s.replay.active || s.replay.picking)
  const pos = mode === 'paper' ? paper.positions[symbol] : undefined
  const mine = draft && draft.sym === symbol ? draft : null
  const waiting = mode === 'paper' && paper.orders.some((o) => o.sym === symbol)
  // open position of the imported broker report for this symbol
  const importedKey = symKey(symbol.slice(symbol.indexOf(':') + 1))
  const importedOrders = useOrders((s) => s.orders)
  const importedSplits = useSplitsFor([importedKey])
  const imp = useMemo(
    () =>
      positionsOf(
        adjustOrders(importedOrders, importedSplits).filter((o) => o.sym === importedKey)
      ).get(importedKey),
    [importedOrders, importedSplits, importedKey]
  )
  const openImp = !!imp && Math.abs(imp.net) > 1e-6 && imp.avg > 0
  const ltp = usePrice(pos || mine || waiting || openImp ? symbol : null)
  const rootRef = useRef<HTMLDivElement>(null)
  // chip widths only ever grow: one width shared by TP and SL, and the widest label seen per entry chip
  const levelW = useRef(0)
  const entryW = useRef(new Map<string, number>())
  const [chipX, setChipX] = useState(readChipX)
  const grabX = useRef<number | null>(null)
  const [drag, setDrag] = useState<{ id: string; price: number } | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  // chip under the pointer (shows its grip and remove button)
  const [over, setOver] = useState<string | null>(null)
  // TP / SL handle under the pointer: tints the chart on its side of the line
  const [zone, setZone] = useState<string | null>(null)

  const span = viewport.top - viewport.bottom || 1
  const fracOf = (price: number) => (price - viewport.bottom) / span
  const topOf = (price: number) => (1 - fracOf(price)) * 100 + '%'
  const visible = (price: number) => fracOf(price) >= 0 && fracOf(price) <= 1

  const groups: Group[] = []

  if (pos && !replaying) {
    const side: Side = pos.qty > 0 ? 'BUY' : 'SELL'
    const gain = ltp === null ? null : (ltp - pos.avg) * pos.qty
    const currency = symbol.startsWith('binance:')
      ? 'USD'
      : /^(upstox|navia):|\.(NS|BO)$/.test(symbol)
        ? 'INR'
        : ''
    groups.push({
      key: 'pos',
      side,
      qty: Math.abs(pos.qty),
      label:
        gain === null
          ? '...'
          : (gain >= 0 ? '+' : '-') + formatPrice(Math.abs(gain)) + ' ' + currency,
      labelColor: gain === null ? undefined : gain >= 0 ? 'var(--c-up)' : 'var(--c-down)',
      price: pos.avg,
      color: side === 'BUY' ? 'var(--c-accent)' : 'var(--c-down)',
      sl: pos.sl,
      tp: pos.tp,
      remove:
        ltp === null
          ? undefined
          : () =>
              placePaper(
                {
                  sym: symbol,
                  side: side === 'BUY' ? 'SELL' : 'BUY',
                  type: 'MARKET',
                  qty: Math.abs(pos.qty),
                  product: 'I'
                },
                ltp
              ),
      setLevel: (k, v) => {
        // a level on the wrong side of the market would fire at once
        const bad =
          v !== undefined &&
          (ltp === null ||
            levelError(side, ltp, k === 'sl' ? v : undefined, k === 'tp' ? v : undefined))
        if (bad) return
        update((s) => {
          const p = s.positions[symbol]
          return p ? { ...s, positions: { ...s.positions, [symbol]: { ...p, [k]: v } } } : s
        })
        tradeToast({
          kind: v === undefined ? 'cancelled' : 'modified',
          title:
            (k === 'sl' ? 'Stop loss' : 'Take profit') +
            (v === undefined ? ' removed on' : ' set on'),
          symbol,
          side,
          detail: v === undefined ? '' : 'position, at ' + formatPrice(v)
        })
      }
    })
  }

  if (!pos && imp && openImp && !replaying) {
    const side: Side = imp.net > 0 ? 'BUY' : 'SELL'
    const gain = ltp === null ? null : (ltp - imp.avg) * imp.net
    const ccy = /\.(NS|BO)$/.test(symbol) || /^(upstox|navia):/.test(symbol) ? 'INR' : ''
    groups.push({
      key: 'pos',
      side,
      qty: Math.abs(Math.round(imp.net * 100) / 100),
      label:
        gain === null ? '...' : (gain >= 0 ? '+' : '-') + formatPrice(Math.abs(gain)) + ' ' + ccy,
      labelColor: gain === null ? undefined : gain >= 0 ? 'var(--c-up)' : 'var(--c-down)',
      price: imp.avg,
      color: side === 'BUY' ? 'var(--c-accent)' : 'var(--c-down)',
      noLevels: true,
      setLevel: () => {}
    })
  }

  if (mode === 'paper' && !replaying) {
    for (const o of paper.orders) {
      // the order being edited in the panel is drawn as the draft instead
      if (o.sym !== symbol || mine?.orderId === o.id) continue
      const kind = o.type === 'LIMIT' ? 'limit' : 'stop'
      const toast = (what: 'modified' | 'cancelled', price: number, type = o.type) =>
        tradeToast({
          kind: what,
          title: (type === 'LIMIT' ? 'Limit' : 'Stop') + ' order ' + what + ' on',
          symbol,
          side: o.side,
          detail: o.qty + ' at ' + formatPrice(price)
        })
      groups.push({
        key: o.id,
        side: o.side,
        qty: o.qty,
        label: (o.side === 'BUY' ? 'Buy ' : 'Sell ') + kind,
        price: o.price,
        color: o.side === 'BUY' ? 'var(--c-accent)' : 'var(--c-down)',
        sl: o.sl,
        tp: o.tp,
        labelAt: (v) =>
          (o.side === 'BUY' ? 'Buy ' : 'Sell ') +
          (ltp === null ? kind : restingType(o.side, v, ltp).toLowerCase()),
        move: (v) => {
          // without a price the waiting type is unknown, and the wrong one would fill at once
          if (ltp === null || levelError(o.side, v, o.sl, o.tp)) return
          const type = restingType(o.side, v, ltp)
          update((s) => ({
            ...s,
            orders: s.orders.map((x) => (x.id === o.id ? { ...x, price: v, type } : x))
          }))
          toast('modified', v, type)
        },
        remove: () => {
          update((s) => ({ ...s, orders: s.orders.filter((x) => x.id !== o.id) }))
          toast('cancelled', o.price)
        },
        setLevel: (k, v) => {
          const bad =
            v !== undefined &&
            levelError(o.side, o.price, k === 'sl' ? v : undefined, k === 'tp' ? v : undefined)
          if (bad) return
          update((s) => ({
            ...s,
            orders: s.orders.map((x) => (x.id === o.id ? { ...x, [k]: v } : x))
          }))
          toast('modified', o.price)
        }
      })
    }
  }

  if (mine && !replaying) {
    const market = mine.type === 'MARKET'
    const price = market ? ltp : mine.price
    if (price !== null && price !== undefined && Number.isFinite(price)) {
      groups.push({
        key: 'draft',
        side: mine.side,
        qty: mine.qty,
        labelAt: (v) =>
          (mine.orderId ? 'Edit ' : 'New ') +
          (mine.side === 'BUY' ? 'buy ' : 'sell ') +
          (ltp === null ? mine.type : restingType(mine.side, v, ltp)).toLowerCase(),
        // dragging picks limit or stop (a market draft too); the ticket can still change it
        move:
          ltp === null
            ? undefined
            : (v) => setDraft({ ...mine, price: v, type: restingType(mine.side, v, ltp) }),
        label:
          (mine.orderId ? 'Edit ' : 'New ') +
          (mine.side === 'BUY' ? 'buy ' : 'sell ') +
          mine.type.toLowerCase(),
        price,
        color: mine.side === 'BUY' ? 'var(--c-accent)' : 'var(--c-down)',
        sl: mine.sl,
        tp: mine.tp,
        remove: () => setDraft(null),
        setLevel: (k, v) => setDraft({ ...mine, [k]: v })
      })
    }
  }

  const currency = symbol.startsWith('binance:')
    ? 'USD'
    : /^(upstox|navia):|\.(NS|BO)$/.test(symbol)
      ? 'INR'
      : ''

  // everything the painters and the hit areas need, computed once per render
  const lays: GroupLay[] = groups.map((g) => {
    const price = drag?.id === g.key ? drag.price : g.price
    const dir = g.side === 'BUY' ? 1 : -1
    const label = drag?.id === g.key && g.labelAt ? g.labelAt(price) : g.label
    const cells: Cell[] = [cell(String(g.qty || ''))]
    if (g.key === 'pos') {
      const [main, ...rest] = label.split(' ')
      cells.push(cell(main, rest.join(' ') || undefined))
    } else cells.push(cell(label))
    const levels: LevelLay[] = []
    const handles: HandleLay[] = []
    for (const [k, short, color, name] of LEVELS) {
      const id = g.key + ':' + k
      const level = drag?.id === id ? drag.price : g[k]
      // the handle stays mounted while it is dragged: unmounting it would drop the pointer capture and end the drag
      if (g[k] === undefined && !g.noLevels)
        handles.push({ k, short, color, name, id, above: (k === 'tp' ? dir : -dir) > 0 })
      if (level === undefined) continue
      if (!Number.isFinite(level)) continue
      const gain = (level - price) * dir * g.qty
      const pct = price ? ((level - price) / price) * 100 : 0
      const lc: Cell[] = [cell(String(g.qty || ''))]
      if (Number.isFinite(gain))
        lc.push(cell((gain >= 0 ? '+' : '-') + formatPrice(Math.abs(gain)), currency || undefined))
      levels.push({
        k,
        short,
        color,
        id,
        level,
        cells: lc,
        w: sum(lc),
        title:
          (pct >= 0 ? '+' : '-') +
          Math.abs(pct).toFixed(2) +
          '% ' +
          (level >= price ? '+' : '-') +
          formatPrice(Math.abs(level - price))
      })
    }
    return {
      g,
      price,
      active: hover === g.key || !!drag?.id.startsWith(g.key + ':'),
      cells,
      w: sum(cells),
      levels,
      handles
    }
  })

  // start at fit-content; widen when a label grows, never narrow while the chip exists
  const lvNeed = Math.max(0, ...lays.flatMap((L) => L.levels.map((lv) => lv.cells[1]?.w ?? 0)))
  levelW.current = lays.some((L) => L.levels.length > 0) ? Math.max(levelW.current, lvNeed) : 0
  const liveKeys = new Set(lays.map((L) => L.g.key))
  for (const k of [...entryW.current.keys()]) if (!liveKeys.has(k)) entryW.current.delete(k)
  for (const L of lays) {
    const e = Math.max(entryW.current.get(L.g.key) ?? 0, L.cells[1].w)
    entryW.current.set(L.g.key, e)
    L.cells[1].w = e
    L.w = sum(L.cells)
    for (const lv of L.levels) {
      if (lv.cells[1]) lv.cells[1].w = levelW.current
      lv.w = sum(lv.cells)
    }
  }

  const paintPlot = (ctx: CanvasRenderingContext2D, W: number, H: number) => {
    if (lays.length === 0) return
    const fam = getComputedStyle(ctx.canvas).fontFamily
    // cssColor can't resolve a var() with a fallback or an unknown name (empty string): never hand canvas an empty colour
    const col = (c: string) => cssColor(ctx, c) || '#ff9800'
    const bg = col('var(--c-bg)')
    const on = col('var(--c-on-accent)')
    const muted = col('var(--c-muted)')
    const x0 = W - chipX
    const yOf = (p: number) => (1 - fracOf(p)) * H
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'

    const text = (c: Cell, x: number, y: number, color: string) => {
      ctx.fillStyle = color
      ctx.font = '600 11px ' + fam
      ctx.fillText(c.text, x + 8, y + 0.5)
      if (c.sub) {
        const w = ctx.measureText(c.text).width
        ctx.font = '600 9px ' + fam
        ctx.fillText(c.sub, x + 8 + w + 3, y + 0.5)
      }
    }

    // a line across the plot, dash-dot or solid
    const hline = (y: number, color: string, solid: boolean) => {
      ctx.strokeStyle = color
      ctx.lineWidth = 1
      ctx.setLineDash(solid ? [] : [10, 3, 2, 3])
      ctx.beginPath()
      ctx.moveTo(0, Math.round(y) + 0.5)
      ctx.lineTo(W, Math.round(y) + 0.5)
      ctx.stroke()
      ctx.setLineDash([])
    }

    const chip = (
      y: number,
      cells: Cell[],
      w: number,
      color: string,
      o: { pos?: boolean; glow?: boolean; grip?: boolean; labelColor?: string }
    ) => {
      const c = col(color)
      ctx.save()
      const ring = () => {
        ctx.globalAlpha = 0.35
        ctx.lineWidth = 5
        ctx.strokeStyle = c
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      if (o.pos) {
        ctx.fillStyle = c
        boxPath(ctx, x0, y, w, false, false)
        if (o.glow) ring()
        ctx.fill()
        ctx.fillStyle = bg
        ctx.beginPath()
        ctx.roundRect(x0 + cells[0].w, y - 8, cells[1].w - 2, 16, 4)
        ctx.fill()
      } else {
        // one outline for grip + chip + tip, so the ring follows the whole shape
        const gw = o.grip ? GRIP : 0
        ctx.fillStyle = bg
        boxPath(ctx, x0 - gw, y, w + gw, true, false)
        if (o.glow) ring()
        ctx.fill()
        ctx.lineWidth = 1
        ctx.strokeStyle = c
        ctx.stroke()
        if (o.grip) {
          ctx.fillStyle = c
          ctx.beginPath()
          ctx.roundRect(x0 - GRIP, y - BOX_H / 2, GRIP, BOX_H, [5, 0, 0, 5])
          ctx.fill()
        }
        ctx.beginPath()
        ctx.moveTo(x0 + cells[0].w + 0.5, y - 10)
        ctx.lineTo(x0 + cells[0].w + 0.5, y + 10)
        ctx.stroke()
      }
      ctx.restore()
      if (o.grip) {
        ctx.fillStyle = on
        grip(ctx, x0 - GRIP + 5, y)
      }
      text(cells[0], x0, y, o.pos ? on : c)
      text(cells[1] ?? cells[0], x0 + cells[0].w, y, col(o.labelColor ?? color))
    }

    const button = (cx: number, y: number, color: string, kind: 'x' | 'minus') => {
      const c = col(color)
      ctx.beginPath()
      ctx.arc(cx, y, 10, 0, Math.PI * 2)
      ctx.fillStyle = kind === 'x' ? c : bg
      ctx.fill()
      ctx.lineWidth = kind === 'x' ? 1.6 : 1.4
      if (kind === 'minus') {
        ctx.strokeStyle = c
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.lineWidth = 1.6
      }
      ctx.strokeStyle = kind === 'x' ? on : c
      ctx.lineCap = 'round'
      ctx.beginPath()
      if (kind === 'x') {
        ctx.moveTo(cx - 3.5, y - 3.5)
        ctx.lineTo(cx + 3.5, y + 3.5)
        ctx.moveTo(cx + 3.5, y - 3.5)
        ctx.lineTo(cx - 3.5, y + 3.5)
      } else {
        ctx.moveTo(cx - 4, y)
        ctx.lineTo(cx + 4, y)
      }
      ctx.stroke()
      ctx.lineCap = 'butt'
    }

    for (const L of lays) {
      const { g } = L
      const isPos = g.key === 'pos'
      const dir = g.side === 'BUY' ? 1 : -1
      const entryVisible = visible(L.price)
      const y = yOf(L.price)

      // tint of the side a hovered TP / SL handle would go to
      for (const h of L.handles) {
        if (!L.active || zone !== h.id || drag || !entryVisible) continue
        const grad = ctx.createLinearGradient(0, y, 0, h.above ? y - 112 : y + 112)
        // color-mix gives the same tint as the old CSS gradient, and 'transparent' is always a valid stop
        grad.addColorStop(0, 'color-mix(in srgb, ' + col(h.color) + ' 18%, transparent)')
        grad.addColorStop(1, 'transparent')
        ctx.fillStyle = grad
        ctx.fillRect(0, h.above ? y - 112 : y, W, 112)
      }

      // tint: the entry chip or line tints every level, a hovered level tints only its own side
      const mainHover =
        L.active && !L.levels.some((lv) => over === lv.id || drag?.id.startsWith(g.key + ':'))
      const lit = (id: string) => mainHover || over === id || drag?.id === id

      // tint between the entry line and each lit level (green TP, orange SL), painted under all chips
      for (const lv of L.levels) {
        if (!lit(lv.id) || L.price === lv.level) continue
        const a = Math.max(0, Math.min(H, yOf(L.price)))
        const b = Math.max(0, Math.min(H, yOf(lv.level)))
        // light while only hovered, stronger on the level being dragged
        ctx.globalAlpha = drag?.id === lv.id ? 0.16 : 0.07
        ctx.fillStyle = col(lv.color)
        ctx.fillRect(0, Math.min(a, b), W, Math.abs(a - b))
        ctx.globalAlpha = 1
      }

      for (const lv of L.levels) {
        if (!visible(lv.level)) continue
        const ly = yOf(lv.level)
        // all round buttons share one vertical axis (x0 - 30)
        hline(ly, col(lv.color), false)
        // hovering any part of the group puts all of its chips in the hover state
        const hot = L.active
        chip(ly, lv.cells, lv.w, lv.color, { glow: hot, grip: hot })
        if (hot) button(x0 - 30, ly, lv.color, 'minus')
      }

      if (!entryVisible) continue
      hline(y, col(g.color), isPos)
      chip(y, L.cells, L.w, g.color, {
        pos: isPos,
        glow: L.active,
        grip: L.active && !isPos && !!g.move,
        labelColor: g.labelColor
      })
      if (L.active && g.remove) button(x0 - 30, y, g.color, 'x')

      if (L.active) {
        for (const h of L.handles) {
          // while it is dragged the level chip follows the pointer, so the handle itself is not drawn
          if (drag?.id === h.id) continue
          const hy = h.above ? y - 36 : y + 16
          const hot = zone === h.id || drag?.id === h.id
          ctx.save()
          ctx.translate(x0 + 2, hy)
          const p = new Path2D(TAG_PATH)
          if (hot) {
            ctx.globalAlpha = 0.35
            ctx.lineWidth = 5
            ctx.strokeStyle = col(h.color)
            ctx.stroke(p)
            ctx.globalAlpha = 1
          }
          ctx.fillStyle = bg
          ctx.strokeStyle = hot ? col(h.color) : muted
          ctx.lineWidth = 1
          ctx.fill(p)
          ctx.stroke(p)
          ctx.restore()
          const tc = hot ? col(h.color) : muted
          ctx.fillStyle = tc
          grip(ctx, x0 + 2 + 9, hy + 10)
          ctx.font = '500 11px ' + fam
          ctx.fillText(h.short, x0 + 2 + 18, hy + 10.5)
        }
      }
      void dir
    }
  }

  const paintPrice = (ctx: CanvasRenderingContext2D, W: number, H: number) => {
    if (lays.length === 0) return
    const fam = getComputedStyle(ctx.canvas).fontFamily
    const bg = cssColor(ctx, 'var(--c-bg)')
    const on = cssColor(ctx, 'var(--c-on-accent)')
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = '600 11px ' + fam
    const tag = (price: number, color: string, solid: boolean) => {
      if (!visible(price)) return
      const y = Math.round((1 - fracOf(price)) * H)
      const c = cssColor(ctx, color)
      ctx.fillStyle = solid ? c : bg
      ctx.fillRect(0, y - 10, W, BOX_H)
      if (!solid) {
        ctx.strokeStyle = c
        ctx.lineWidth = 1
        ctx.strokeRect(0.5, y - 9.5, W - 1, BOX_H - 1)
      }
      ctx.fillStyle = solid ? on : c
      ctx.fillText(formatPrice(price), 8, y + 0.5)
    }
    for (const L of lays) {
      tag(L.price, L.g.color, L.g.key === 'pos')
      for (const lv of L.levels) tag(lv.level, lv.color, false)
    }
  }

  const priceAt = (e: PointerEvent) => {
    const rect = rootRef.current!.getBoundingClientRect()
    const y = Math.min(rect.height, Math.max(0, e.clientY - rect.top))
    return Math.round((viewport.top - (y / rect.height) * span) * 100) / 100
  }

  // on an unfilled order or draft, a TP / SL released on the entry chip is unset; a filled position keeps it (breakeven)
  const commitLevel = (L: GroupLay, k: Level, v: number) => {
    const away = Math.abs(v - L.price)
    if (L.g.key === 'pos' || (away / span) * rootRef.current!.clientHeight > BOX_H)
      L.g.setLevel(k, v)
    else if (L.g[k] !== undefined) L.g.setLevel(k, undefined)
  }

  // pointer handlers of anything draggable; commit gets the price on release
  const dragProps = (id: string, commit: (price: number) => void) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) setDrag({ id, price: priceAt(e) })
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      // a plain click moves nothing
      if (drag?.id !== id) return
      setDrag(null)
      commit(priceAt(e))
    },
    onPointerCancel: () => setDrag(null)
  })

  // Hover is decided from the pointer position against generous rectangles (chip, buttons, handles, level chips),
  // not from enter/leave events: no gap between them can drop it, and the painted state always matches.
  const probe = (px: number, py: number, W: number, H: number) => {
    if (drag) return null
    const x0 = W - chipX
    let g: string | null = null
    let o: string | null = null
    for (const L of lays) {
      if (visible(L.price)) {
        const dy = Math.abs(py - (1 - fracOf(L.price)) * H)
        const line = dy <= (window.innerWidth < 768 ? 14 : 6)
        const chip = px >= x0 - 56 && px <= x0 + L.w + TIP + 4 && dy <= 10
        const ext = L.active && px >= x0 - 56 && px <= x0 + 204 && dy <= 36
        if (line || chip || ext) g = g ?? L.g.key
      }
      for (const lv of L.levels) {
        if (!visible(lv.level)) continue
        const dy = Math.abs(py - (1 - fracOf(lv.level)) * H)
        if (px >= x0 - 56 && px <= x0 + lv.w + TIP + 4 && dy <= 10) {
          o = o ?? lv.id
          g = g ?? L.g.key
        }
      }
    }
    return { g, o }
  }
  // horizontal drag of the position chip: moves every chip and line label of the chart sideways
  const sideProps = (w: number) => {
    const end = (e: PointerEvent<HTMLElement>) => {
      if (grabX.current === null) return
      grabX.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.releasePointerCapture(e.pointerId)
      try {
        local.setNumber(CHIP_KEY, chipX)
      } catch {
        // storage unavailable: the offset just is not remembered
      }
    }
    return {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        const r = rootRef.current!.getBoundingClientRect()
        grabX.current = e.clientX - r.left - (r.width - chipX)
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (grabX.current === null || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        const r = rootRef.current!.getBoundingClientRect()
        const left = e.clientX - r.left - grabX.current
        setChipX(Math.round(Math.min(r.width - 60, Math.max(w + TIP + 8, r.width - left))))
      },
      onPointerUp: end,
      onPointerCancel: end
    }
  }
  const probeRef = useRef(probe)
  probeRef.current = probe
  useEffect(() => {
    const onMove = (e: globalThis.PointerEvent) => {
      const r = rootRef.current?.getBoundingClientRect()
      if (!r) return
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      const inside = px >= 0 && py >= 0 && px <= r.width && py <= r.height
      const res = inside ? probeRef.current(px, py, r.width, r.height) : { g: null, o: null }
      if (!res) return
      setHover(res.g)
      setOver(res.o)
    }
    window.addEventListener('pointermove', onMove)
    // a tap has no hover: the press itself selects the line under the finger
    window.addEventListener('pointerdown', onMove, true)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove, true)
    }
  }, [])

  useScenePaint(70, paintPlot)
  useScenePaint(70, paintPrice, { region: 'price' })

  if (replaying || lays.length === 0) return null

  // transparent hit area at x offset dx from the chip's left edge
  const at = (dx: number) => 'calc(100% - ' + (chipX - dx) + 'px)'
  const hit = 'pointer-events-auto absolute touch-none select-none '

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-20">
      {lays.map((L) => {
        const { g } = L
        const y = { top: topOf(L.price), marginTop: -10 }
        // double click opens a waiting limit / stop order in the order panel for editing
        const openPanel = (e: { stopPropagation: () => void }) => {
          e.stopPropagation()
          const o = mode === 'paper' ? paper.orders.find((x) => x.id === g.key) : undefined
          if (!o) return
          setDraft({
            sym: o.sym,
            side: o.side,
            type: o.type,
            qty: o.qty,
            price: o.price,
            sl: o.sl,
            tp: o.tp,
            product: useTradeSettings.getState().product,
            orderId: o.id
          })
        }
        return (
          <div key={g.key}>
            {visible(L.price) && (
              <>
                {/* hovering the price line itself opens the TP / SL handles */}
                <div
                  className="pointer-events-auto absolute left-0 right-0 h-[10px]"
                  style={{ top: topOf(L.price), marginTop: -5 }}
                  onDoubleClick={openPanel}
                />
                <div
                  className={hit + 'h-5'}
                  style={{
                    ...y,
                    left: at(g.key !== 'pos' && g.move && L.active ? -GRIP : 0),
                    width:
                      L.w +
                      (g.key === 'pos' ? 0 : TIP) +
                      (g.key !== 'pos' && g.move && L.active ? GRIP : 0),
                    cursor: g.move ? 'ns-resize' : g.key === 'pos' ? 'ew-resize' : 'default'
                  }}
                  {...(g.move ? dragProps(g.key, g.move) : g.key === 'pos' ? sideProps(L.w) : {})}
                  onDoubleClick={openPanel}
                />
                {L.active && g.remove && (
                  <button
                    type="button"
                    title={g.key === 'pos' ? 'Close position' : 'Cancel'}
                    className={hit + 'h-5 cursor-pointer'}
                    style={{ ...y, left: at(-40), width: 20 }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={g.remove}
                  />
                )}
                {L.active &&
                  L.handles.map((h) => (
                    <div
                      key={h.k}
                      className={hit + 'h-5 cursor-ns-resize'}
                      style={{
                        top: topOf(L.price),
                        marginTop: h.above ? -36 : 16,
                        left: at(2),
                        width: TAG_W
                      }}
                      onPointerEnter={() => setZone(h.id)}
                      onPointerLeave={() => setZone((z) => (z === h.id ? null : z))}
                      {...dragProps(h.id, (v) => {
                        // the handle unmounts once the level exists, so no pointerleave fires
                        setZone(null)
                        commitLevel(L, h.k, v)
                      })}
                    />
                  ))}
              </>
            )}
            {L.levels.map((lv) => {
              if (!visible(lv.level)) return null
              const ly = { top: topOf(lv.level), marginTop: -10 }
              return (
                <div key={lv.k}>
                  <div
                    className={hit + 'h-5 cursor-ns-resize'}
                    style={{ ...ly, left: at(-GRIP), width: lv.w + TIP + GRIP }}
                    {...dragProps(lv.id, (v) => commitLevel(L, lv.k, v))}
                  />
                  {over === lv.id && (
                    <button
                      type="button"
                      title={'Remove ' + lv.short}
                      className={hit + 'h-5 cursor-pointer'}
                      style={{ ...ly, left: at(-40), width: 20 }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => g.setLevel(lv.k, undefined)}
                    />
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

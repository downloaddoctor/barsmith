import { useEffect, useState } from 'react'
import { market, upstoxCall } from '@barsmith/data-adapters'
import { nameOf } from './format'
import { useLtp } from './ltp'
import { ORDER_TZ } from './orders'
import type { Order } from './orders'
import { useOrders } from './ordersStore'
import { openLotsOf, positionsOf, tradesOf } from './positions'
import { adjustOrders, useSplitsFor } from './splits'
import { forget, shared } from './shared'
import { cancelLive, placePaper, useTrading } from './trading'
import type { LiveRow } from './trading'

// one shape for every account (imported report, paper, live broker), so they all render the same

export interface OpenItem {
  sym: string
  name: string
  // signed: negative = short
  net: number
  avg: number
  ltp: number | null
  // contract multiplier for P&L
  mult: number
  // latest execution (seconds), 0 = unknown
  time: number
  // executions of this symbol, newest first
  list: Order[]
  note?: string
}

// one entry of an order's activity history, as the broker reported it
export interface OrderEvent {
  time: string
  title: string
  detail: string
}

export interface PendingItem {
  id: string
  sym: string
  name: string
  side: 'BUY' | 'SELL' | null
  text: string
  price: number | null
  ltp: number | null
  detail: string
  // activity history of the order, oldest first
  log?: OrderEvent[]
  cancel: () => Promise<void> | void
}

export interface ClosedItem {
  id: string
  sym: string
  name: string
  side: 'BUY' | 'SELL'
  qty: number
  entry: number
  exit: number
  pnl: number
  entryTime: number | null
  time: number
  // activity history of the entry and exit orders, oldest first
  log?: OrderEvent[]
}

export type OrdersView = 'open' | 'pending' | 'closed'

export interface AccountData {
  // the orders tab being shown; sources that load per view (Navia) fetch only what it needs
  setView?: (view: OrdersView) => void
  // a position card was opened: load the executions listed inside it
  loadTrades?: () => void
  open: OpenItem[]
  pending: PendingItem[]
  closed: ClosedItem[]
  orders: Order[]
  realized: number
  // cash available in the live broker account; undefined when the source has no balance
  balance?: number
  loading: boolean
  error: string
  empty: string
  // records a closing order at a price the user types (imported reports)
  closeAt?: (item: OpenItem, price: number) => void
  // closes at the market price (paper)
  closeNow?: (item: OpenItem) => void
  removeOrder?: (id: string) => void
  // cancelling sends a real request: ask first
  confirmCancel?: boolean
}

const EPS = 1e-6

function bySym(orders: Order[]): Map<string, Order[]> {
  const by = new Map<string, Order[]>()
  for (const o of [...orders].sort((a, b) => b.time - a.time)) {
    const a = by.get(o.sym)
    if (a) a.push(o)
    else by.set(o.sym, [o])
  }
  return by
}

export function useImportedData(): AccountData {
  const raw = useOrders((s) => s.orders)
  const addManual = useOrders((s) => s.addManual)
  const removeOrder = useOrders((s) => s.removeOrder)
  const splits = useSplitsFor([...new Set(raw.map((o) => o.sym))].sort())
  const orders = adjustOrders(raw, splits)
  const all = [...positionsOf(orders).values()]
  const held = all.filter((p) => Math.abs(p.net) > EPS)
  const ltp = useLtp(held.map((p) => p.sym).sort())
  const lots = openLotsOf(orders)

  return {
    open: held.map((p) => {
      const list = lots.get(p.sym) ?? []
      return {
        sym: p.sym,
        name: nameOf(p.sym),
        net: p.net,
        avg: p.avg,
        ltp: ltp[p.sym] ?? null,
        mult: 1,
        time: list[0]?.time ?? 0,
        list
      }
    }),
    pending: [],
    closed: tradesOf(orders).map((t) => ({ ...t, name: nameOf(t.sym) })),
    orders,
    realized: all.reduce((a, p) => a + p.realized, 0),
    loading: false,
    error: '',
    empty: 'No orders. Use Switch account → Import orders to add a broker report.',
    closeAt: (item, price) =>
      addManual({
        id: 'manual|' + item.sym + '|' + Date.now(),
        sym: item.sym,
        side: item.net > 0 ? 'SELL' : 'BUY',
        qty: Math.abs(item.net),
        price,
        time: Math.floor(Date.now() / 1000),
        manual: true,
        src: item.list[0]?.src
      }),
    removeOrder
  }
}

export function useQuotes(ids: string[]): Record<string, number> {
  const key = [...new Set(ids)].sort().join(',')
  const [q, setQ] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!key) return
    const list = key.split(',')
    const ctl = new AbortController()
    const load = async () => {
      try {
        const r = await market.quotes(list, ctl.signal)
        if (ctl.signal.aborted) return
        const next: Record<string, number> = {}
        for (const id of list) if (r[id]) next[id] = r[id].price
        setQ(next)
      } catch {
        // retried on the next poll
      }
    }
    void load()
    const t = setInterval(() => void load(), 3000)
    return () => {
      ctl.abort()
      clearInterval(t)
    }
  }, [key])
  return q
}

const levels = (sl?: number, tp?: number) =>
  [sl === undefined ? '' : 'SL ' + sl, tp === undefined ? '' : 'TP ' + tp]
    .filter(Boolean)
    .join('  ')

export function usePaperData(): AccountData {
  const paper = useTrading((s) => s.paper)
  const update = useTrading((s) => s.update)
  const q = useQuotes([...Object.keys(paper.positions), ...paper.orders.map((o) => o.sym)])
  const orders: Order[] = []
  ;(paper.marks ?? []).forEach((m, i) => {
    // marks saved before qty/price were recorded cannot be listed
    if (m.qty === undefined || m.price === undefined) return
    orders.push({
      id: 'paper|' + i,
      sym: m.sym,
      side: m.side,
      qty: m.qty,
      price: m.price,
      time: m.time
    })
  })
  const lots = openLotsOf(orders)

  return {
    open: Object.entries(paper.positions).map(([sym, p]) => {
      const list = lots.get(sym) ?? []
      return {
        sym,
        name: nameOf(sym),
        net: p.qty,
        avg: p.avg,
        ltp: q[sym] ?? null,
        mult: 1,
        time: list[0]?.time ?? p.time ?? 0,
        list,
        note: levels(p.sl, p.tp)
      }
    }),
    pending: paper.orders.map((o) => ({
      id: o.id,
      sym: o.sym,
      name: nameOf(o.sym),
      side: o.side,
      text: (o.type === 'LIMIT' ? 'Limit ' : 'Stop ') + o.qty,
      price: o.price,
      ltp: q[o.sym] ?? null,
      detail: levels(o.sl, o.tp),
      cancel: () => update((s) => ({ ...s, orders: s.orders.filter((x) => x.id !== o.id) }))
    })),
    closed: (paper.closed ?? []).map((c) => ({
      ...c,
      name: nameOf(c.sym),
      entryTime: c.entryTime ?? null
    })),
    orders,
    realized: paper.realized,
    loading: false,
    error: '',
    empty: 'No paper trades yet. Press Trade to place one.',
    closeNow: (item) => {
      if (item.ltp === null) return
      placePaper(
        {
          sym: item.sym,
          side: item.net > 0 ? 'SELL' : 'BUY',
          type: 'MARKET',
          qty: Math.abs(item.net),
          product: 'I'
        },
        item.ltp
      )
    }
  }
}

// ---- Upstox ----

interface Raw {
  instrument_token?: string
  trading_symbol?: string
  tradingsymbol?: string
  symbol?: string
  scrip_name?: string
  strike_price?: string | number
  option_type?: string
  expiry?: string
  order_id?: string
  gtt_order_id?: string
  trade_id?: string
  trade_date?: string
  exchange_timestamp?: string
  order_timestamp?: string
  transaction_type?: 'BUY' | 'SELL'
  quantity: number
  t1_quantity?: number
  price?: number
  trigger_price?: number
  average_price?: number
  buy_price?: number
  sell_price?: number
  last_price?: number
  multiplier?: number
  status?: string
  rules?: Array<{ strategy: string; trigger_price: number; status?: string }>
}

interface Reply {
  data?: Raw[]
  meta_data?: { page?: { total_pages?: number } }
}

const DONE = /complete|rejected|cancel/i
const RULE_DONE = /completed|cancelled|failed|expired/i
const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec'

const liveSym = (x: Raw) =>
  x.instrument_token
    ? 'upstox:' + x.instrument_token
    : // no instrument key (old F&O trades): '#' marks a symbol that cannot be charted
      '#' + [x.symbol || x.scrip_name, x.expiry, x.strike_price, x.option_type].join(' ')
const liveName = (x: Raw) =>
  x.trading_symbol || x.tradingsymbol || x.symbol || x.scrip_name || x.instrument_token || '-'

// exchange time (IST), as '2023-10-19 09:23:23' or '03-Aug-2017 15:03:42'
function istSeconds(s: string): number {
  const iso = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(s)
  const dmy = /^(\d\d)-([A-Za-z]{3})-(\d{4}) (\d\d):(\d\d):(\d\d)/.exec(s)
  const p = iso
    ? [+iso[1], +iso[2] - 1, +iso[3], +iso[4], +iso[5], +iso[6]]
    : dmy
      ? [+dmy[3], MONTHS.indexOf(dmy[2].toLowerCase()) / 3, +dmy[1], +dmy[4], +dmy[5], +dmy[6]]
      : null
  if (!p) return Math.floor(Date.now() / 1000)
  return Date.UTC(p[0], p[1], p[2], p[3], p[4], p[5]) / 1000 - ORDER_TZ
}

/** Past trades of every segment, as far back as Upstox serves them (3 financial years). */
async function history(): Promise<Raw[]> {
  const now = new Date(Date.now() + ORDER_TZ * 1000)
  const fy = now.getUTCFullYear() - (now.getUTCMonth() < 3 ? 1 : 0)
  const out: Raw[] = []
  for (let page = 1; page <= 50; page++) {
    const r = await upstoxCall<Reply>('historicalTrades', {
      query: {
        start_date: fy - 2 + '-04-01',
        end_date: now.toISOString().slice(0, 10),
        page_number: page,
        page_size: 100
      }
    })
    out.push(...(r.data ?? []))
    if (page >= (r.meta_data?.page?.total_pages ?? 1)) break
  }
  return out
}

// every reader of the Upstox account goes through these, so one request serves them all
const read = async (name: Parameters<typeof upstoxCall>[0]): Promise<Raw[]> =>
  (await shared('upstox:' + name, 9000, () => upstoxCall<Reply>(name))).data ?? []
const pastTrades = (): Promise<Raw[]> => shared('upstox:history', 600000, history)

// executions from the past trades and today's trades
function upstoxOrders(past: Raw[], today: Raw[]) {
  const names = new Map<string, string>()
  const fills = new Map<string, Order>()
  const add = (x: Raw, price: number, time: number) => {
    const sym = liveSym(x)
    const side = x.transaction_type ?? 'BUY'
    const id = sym + '|' + side + '|' + x.trade_id
    names.set(sym, liveName(x))
    fills.set(id, { id, sym, side, qty: x.quantity, price, time })
  }
  // history has the date only: end of that day, so a daily chart lands on its candle
  for (const x of [...past].sort((a, b) => Number(a.trade_id) - Number(b.trade_id)))
    add(x, x.price ?? 0, istSeconds(x.trade_date + ' 23:59:59'))
  // today's trades carry the exact time and replace the history entry
  for (const x of today)
    add(x, x.average_price ?? 0, istSeconds(x.exchange_timestamp ?? x.order_timestamp ?? ''))
  return { orders: [...fills.values()], names }
}

export async function upstoxFills(): Promise<Order[]> {
  const [past, today] = await Promise.all([pastTrades(), read('trades')])
  return upstoxOrders(past, today).orders
}

interface Snapshot {
  positions: Raw[]
  holdings: Raw[]
  orders: Raw[]
  gtt: Raw[]
  today: Raw[]
  error: string
}

export function useLiveData(): AccountData {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [past, setPast] = useState<Raw[]>([])
  const [pastError, setPastError] = useState('')
  const [round, setRound] = useState(0)

  useEffect(() => {
    let off = false
    pastTrades().then(
      (rows) => {
        if (off) return
        setPast(rows)
        setPastError('')
      },
      (e: Error) => {
        if (!off) setPastError('Past trades: ' + e.message)
      }
    )
    return () => {
      off = true
    }
  }, [round])

  useEffect(() => {
    let off = false
    const load = async () => {
      let error = ''
      const get = async (name: Parameters<typeof upstoxCall>[0]) => {
        try {
          return await read(name)
        } catch (e) {
          error = (e as Error).message
          return []
        }
      }
      const [positions, holdings, orders, gtt, today] = await Promise.all([
        get('positions'),
        get('holdings'),
        get('orderBook'),
        get('gttOrders'),
        get('trades')
      ])
      if (!off) setSnap({ positions, holdings, orders, gtt, today, error })
    }
    void load()
    const t = setInterval(() => {
      if (document.visibilityState !== 'hidden') void load()
    }, 10000)
    return () => {
      off = true
      clearInterval(t)
    }
  }, [round])

  const { orders, names } = upstoxOrders(past, snap?.today ?? [])
  const lists = bySym(orders)

  const held = new Map<string, OpenItem>()
  for (const x of [...(snap?.holdings ?? []), ...(snap?.positions ?? [])]) {
    const qty = x.quantity + (x.t1_quantity ?? 0)
    if (!qty) continue
    const sym = liveSym(x)
    const avg = x.average_price || (qty > 0 ? x.buy_price : x.sell_price) || 0
    const old = held.get(sym)
    const net = (old?.net ?? 0) + qty
    const list = lists.get(sym) ?? []
    held.set(sym, {
      sym,
      name: liveName(x),
      net,
      avg: old && net ? (old.avg * old.net + avg * qty) / net : avg,
      ltp: x.last_price ?? null,
      mult: x.multiplier ?? 1,
      time: list[0]?.time ?? 0,
      list
    })
  }

  const cancel = async (row: LiveRow) => {
    await cancelLive(row)
    forget('upstox:')
    setRound((n) => n + 1)
  }
  const pending: PendingItem[] = [
    ...(snap?.orders ?? [])
      .filter((o) => !DONE.test(o.status ?? ''))
      .map((o) => ({
        id: o.order_id!,
        sym: liveSym(o),
        name: liveName(o),
        side: o.transaction_type ?? null,
        text: String(o.quantity),
        price: o.price || o.trigger_price || null,
        ltp: null,
        detail: o.status ?? '',
        cancel: () => cancel({ id: o.order_id!, kind: 'order', text: liveName(o) })
      })),
    ...(snap?.gtt ?? [])
      .filter((g) => g.rules?.some((r) => !RULE_DONE.test(r.status ?? '')))
      .map((g) => ({
        id: g.gtt_order_id!,
        sym: liveSym(g),
        name: liveName(g),
        side: g.transaction_type ?? null,
        text: 'GTT ' + g.quantity,
        price: null,
        ltp: null,
        detail: g.rules!.map((r) => r.strategy + ' ' + r.trigger_price).join(', '),
        cancel: () => cancel({ id: g.gtt_order_id!, kind: 'gtt', text: liveName(g) })
      }))
  ]
  const closed = tradesOf(orders).map((t) => ({ ...t, name: names.get(t.sym) ?? nameOf(t.sym) }))

  return {
    open: [...held.values()].filter((p) => Math.abs(p.net) > EPS),
    pending,
    closed,
    orders,
    realized: closed.reduce((a, t) => a + t.pnl, 0),
    loading: !snap,
    error: [snap?.error, pastError].filter(Boolean).join(' · '),
    empty: 'No positions, orders or trades.',
    confirmCancel: true
  }
}

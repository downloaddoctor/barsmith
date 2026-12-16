import { useEffect, useState } from 'react'
import {
  naviaAccount,
  naviaCall,
  naviaCancelOrder,
  naviaFunds,
  naviaPositions
} from '@barsmith/data-adapters'
import type { NaviaAccount, NaviaPosition } from '@barsmith/data-adapters'
import { nameOf } from './format'
import { ORDER_TZ } from './orders'
import type { Order } from './orders'
import { openLotsOf, tradesOf } from './positions'
import type { AccountData, OpenItem, OrdersView, PendingItem } from './accountData'

// what each tab needs from the API
const NEED: Record<OrdersView, string[]> = {
  open: ['positions'],
  pending: ['orders'],
  closed: ['trades']
}

// Navia live account (data-adapters providers/navia.ts). Row fields come from the PositionBook, ActivityOrderBook and
// TradeBook replies of the web client HAR. A row opens the chart of the same stock from the Navia provider
// ('navia:RVNL-EQ', BSE 'navia:BSE:<tsym>:<token>'); rows without an id are not listed.

// Open also needs TradeBook once a position card was opened (its execution rows)
const needOf = (view: OrdersView, withTrades: boolean): string[] =>
  view === 'open' && withTrades ? [...NEED.open, 'trades'] : NEED[view]

interface RawOrder {
  exch?: string
  tsym?: string
  trantype?: string
  qty?: number
  prc?: number
  prctyp?: string
  exchsts?: string
  ordno?: string
  cl_ord_id?: string
  trgprc?: number
  fillshares?: number
  ordenttm?: string
}

interface RawTrade {
  ExchangeSegment?: string
  BuySell?: string
  Symbol?: string
  TradedQty?: number
  Price?: number
  TradeDate?: string
  TradeId?: string
  OrderNo?: string
}

interface Reply<K extends string, V> {
  Status?: string
  Message?: string
  ResponceDataObject?: { [P in K]?: V } | null
}

const DONE = /traded|reject|cancel|expired/i
const OPEN = /pending|modified|open|trigger/i

// ActivityOrderBook is an activity log: one row per event ('Order Received', 'ORDER PENDING', 'ORDER MODIFIED',
// 'ORDER TRADED' ...), so one order has several rows. An order is still working only when none of its rows is final;
// the newest working row carries the current cl_ord_id (it changes on modify) and price.
interface Working {
  o: RawOrder
  log: { time: string; text: string }[]
}

// one line per event: the first shows the order, the next ones only the fields that changed since the row before
function logOf(list: RawOrder[]): { time: string; text: string }[] {
  const rows = [...list].sort((a, b) => (a.ordenttm ?? '').localeCompare(b.ordenttm ?? ''))
  const out: { time: string; text: string }[] = []
  let prev: RawOrder | null = null
  for (const r of rows) {
    const parts: string[] = []
    if (!prev) {
      parts.push([r.trantype, r.qty, r.prc ? '@ ' + r.prc : '', r.prctyp].filter(Boolean).join(' '))
    } else {
      if (r.prc !== prev.prc) parts.push('price ' + prev.prc + ' → ' + r.prc)
      if (r.qty !== prev.qty) parts.push('qty ' + prev.qty + ' → ' + r.qty)
      if (r.trgprc !== prev.trgprc) parts.push('trigger ' + prev.trgprc + ' → ' + r.trgprc)
      if (r.prctyp !== prev.prctyp) parts.push(prev.prctyp + ' → ' + r.prctyp)
    }
    if (r.exchsts && r.exchsts !== prev?.exchsts) parts.push(r.exchsts)
    prev = r
    if (parts.length) out.push({ time: (r.ordenttm ?? '').slice(11, 19), text: parts.join(' · ') })
  }
  return out
}

function workingOrders(rows: RawOrder[]): Working[] {
  const by = new Map<string, RawOrder[]>()
  for (const o of rows) {
    if (!o.ordno) continue
    const a = by.get(o.ordno)
    if (a) a.push(o)
    else by.set(o.ordno, [o])
  }
  const out: Working[] = []
  for (const list of by.values()) {
    if (list.some((o) => DONE.test(o.exchsts ?? ''))) continue
    const open = list
      .filter((o) => OPEN.test(o.exchsts ?? ''))
      .sort((a, b) => (a.ordenttm ?? '').localeCompare(b.ordenttm ?? ''))
    if (open.length) out.push({ o: open[open.length - 1], log: logOf(list) })
  }
  return out
}
const EPS = 1e-6

/** Chart symbol of a Navia instrument: NSE 'RVNL-EQ' = 'navia:RVNL-EQ' (the Navia provider); BSE needs the row token ('navia:BSE:<tsym>:<token>'), else null (row not listed). */
export function naviaChartSym(
  exch: string | undefined,
  tsym: string,
  token?: number
): string | null {
  if (exch === 'BSE' && token && token > 0) return 'navia:BSE:' + tsym + ':' + token
  if (exch !== 'BSE') return 'navia:' + tsym
  // a BSE row without a token has no Navia id: it is not listed (no other provider's data is shown for a broker account)
  return null
}

// 'DD-MM-YYYY HH:MM:SS:ms' (IST) -> epoch seconds
function tradeTime(s: string | undefined): number {
  const m = /^(\d\d)-(\d\d)-(\d{4}) (\d\d):(\d\d):(\d\d)/.exec(s ?? '')
  if (!m) return Math.floor(Date.now() / 1000)
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]) / 1000 - ORDER_TZ
}

async function pull<K extends string, V>(
  a: NaviaAccount,
  activity: string,
  key: K,
  extra: Record<string, unknown>
): Promise<V[]> {
  const r = await naviaCall<Reply<K, V[]>>(activity, { ...a, prd: '', ...extra })
  if (r.Status && r.Status.toUpperCase() !== 'OK')
    throw new Error(r.Message ?? activity + ' failed')
  return r.ResponceDataObject?.[key] ?? []
}

interface Snapshot {
  positions: NaviaPosition[]
  orders: RawOrder[]
  trades: RawTrade[]
  balance?: number
  // data sets loaded at least once
  got: string[]
  error: string
}

export function useNaviaData(): AccountData {
  const [view, setView] = useState<OrdersView>('open')
  const [withTrades, setWithTrades] = useState(false)
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [round, setRound] = useState(0)

  useEffect(() => {
    let off = false
    let busy = false
    const load = async () => {
      // a refresh still running (slow reply) is not started again by the timer
      if (busy) return
      busy = true
      try {
        await refresh()
      } finally {
        busy = false
      }
    }
    const refresh = async () => {
      const a = naviaAccount()
      if (!a) {
        if (!off)
          setSnap({
            positions: [],
            orders: [],
            trades: [],
            got: ['positions', 'orders', 'trades'],
            error: 'Navia not logged in'
          })
        return
      }
      let error = ''
      const get = async <T>(fn: () => Promise<T[]>): Promise<T[]> => {
        try {
          return await fn()
        } catch (e) {
          error = (e as Error).message
          return []
        }
      }
      const need = needOf(view, withTrades)
      const want = (k: string) => need.includes(k)
      const [positions, orders, trades, funds] = await Promise.all([
        want('positions') ? get(() => naviaPositions()) : null,
        want('orders')
          ? get(() =>
              pull<'AllOrders', RawOrder>(a, 'ActivityOrderBook', 'AllOrders', { status: 'ALL' })
            )
          : null,
        want('trades')
          ? get(() => pull<'AllTrades', RawTrade>(a, 'TradeBook', 'AllTrades', {}))
          : null,
        get(async () => [(await naviaFunds()).available])
      ])
      if (!off)
        setSnap((s) => ({
          positions: positions ?? s?.positions ?? [],
          orders: orders ?? s?.orders ?? [],
          trades: trades ?? s?.trades ?? [],
          balance: funds[0],
          got: [...new Set([...(s?.got ?? []), ...need])],
          error
        }))
    }
    void load()
    const t = setInterval(() => {
      if (document.visibilityState !== 'hidden') void load()
    }, 10000)
    return () => {
      off = true
      clearInterval(t)
    }
  }, [round, view, withTrades])

  const orders: Order[] = (snap?.trades ?? [])
    .filter((x) => naviaChartSym(x.ExchangeSegment, x.Symbol ?? ''))
    .map((x) => ({
      id: 'navia|' + (x.TradeId ?? x.OrderNo),
      sym: naviaChartSym(x.ExchangeSegment, x.Symbol ?? '') ?? '',
      side: x.BuySell?.toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
      qty: x.TradedQty ?? 0,
      price: x.Price ?? 0,
      time: tradeTime(x.TradeDate)
    }))
  const lots = openLotsOf(orders)
  const closed = tradesOf(orders).map((t) => ({ ...t, name: nameOf(t.sym) }))

  const open: OpenItem[] = (snap?.positions ?? [])
    .filter((p) => Math.abs(p.netqty) > EPS && naviaChartSym(p.exch, p.tsym, p.token))
    .map((p) => {
      const sym = naviaChartSym(p.exch, p.tsym, p.token) ?? ''
      const list = lots.get(sym) ?? []
      return {
        sym,
        name: p.tsym,
        net: p.netqty,
        avg: p.netavgprc,
        ltp: p.lp || null,
        mult: 1,
        time: list[0]?.time ?? 0,
        list,
        note: p.prd
      }
    })

  const pending: PendingItem[] = workingOrders(snap?.orders ?? [])
    .filter(({ o }) => naviaChartSym(o.exch, o.tsym ?? ''))
    .map(({ o, log }) => ({
      log,
      id: o.ordno!,
      sym: naviaChartSym(o.exch, o.tsym ?? '') ?? '',
      name: o.tsym ?? '',
      side: o.trantype?.toUpperCase() === 'SELL' ? ('SELL' as const) : ('BUY' as const),
      text: String(o.qty ?? ''),
      price: o.prc || o.trgprc || null,
      ltp: null,
      detail: [o.prctyp, o.exchsts].filter(Boolean).join(' · '),
      cancel: async () => {
        const a = naviaAccount()
        if (!a) throw new Error('Navia not logged in')
        const r = await naviaCancelOrder({ ...a, ordno: o.ordno!, cl_ord_id: o.cl_ord_id ?? '' })
        if (r.Status && r.Status.toUpperCase() !== 'OK')
          throw new Error(r.Message ?? 'Cancel failed')
        // NaviaReply has no StatusCode: the order may not exist any more, so refresh either way
        setRound((n) => n + 1)
      }
    }))

  // realized P&L of today comes from the position rows (closed ones keep their rpnl)
  const realized = (snap?.positions ?? []).reduce((s, p) => s + (p.rpnl || 0), 0)

  return {
    open,
    pending,
    closed,
    orders,
    realized,
    balance: snap?.balance,
    loading: !snap || needOf(view, withTrades).some((k) => !snap.got.includes(k)),
    setView,
    loadTrades: () => setWithTrades(true),
    error: snap?.error ?? '',
    empty: 'No positions, orders or trades.',
    confirmCancel: true
  }
}

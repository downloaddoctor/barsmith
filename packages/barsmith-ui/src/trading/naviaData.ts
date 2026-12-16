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
import type { AccountData, OpenItem, PendingItem } from './accountData'

// Navia live account (data-adapters providers/navia.ts). Row fields come from the PositionBook, ActivityOrderBook and
// TradeBook replies of the web client HAR. Charts have no Navia provider, so a row opens the Yahoo chart of the same
// stock ('yahoo:RVNL.NS' / '.BO'), which is how Navia symbols ('RVNL-EQ') map onto the app.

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
const EPS = 1e-6

/** Chart symbol of a Navia instrument: 'RVNL-EQ' on NSE = 'yahoo:RVNL.NS', on BSE '.BO'. */
export function naviaChartSym(exch: string | undefined, tsym: string): string {
  const base = tsym.replace(/-(EQ|BE|A|B|BZ|T|X|XT|Z|SM|ST)$/i, '')
  return 'yahoo:' + base + (exch === 'BSE' ? '.BO' : '.NS')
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
  error: string
}

export function useNaviaData(): AccountData {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [round, setRound] = useState(0)

  useEffect(() => {
    let off = false
    const load = async () => {
      const a = naviaAccount()
      if (!a) {
        if (!off) setSnap({ positions: [], orders: [], trades: [], error: 'Navia not logged in' })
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
      const [positions, orders, trades, funds] = await Promise.all([
        get(() => naviaPositions()),
        get(() =>
          pull<'AllOrders', RawOrder>(a, 'ActivityOrderBook', 'AllOrders', { status: 'ALL' })
        ),
        get(() => pull<'AllTrades', RawTrade>(a, 'TradeBook', 'AllTrades', {})),
        get(async () => [(await naviaFunds()).available])
      ])
      if (!off) setSnap({ positions, orders, trades, balance: funds[0], error })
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

  const orders: Order[] = (snap?.trades ?? []).map((x) => ({
    id: 'navia|' + (x.TradeId ?? x.OrderNo),
    sym: naviaChartSym(x.ExchangeSegment, x.Symbol ?? ''),
    side: x.BuySell?.toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
    qty: x.TradedQty ?? 0,
    price: x.Price ?? 0,
    time: tradeTime(x.TradeDate)
  }))
  const lots = openLotsOf(orders)
  const closed = tradesOf(orders).map((t) => ({ ...t, name: nameOf(t.sym) }))

  const open: OpenItem[] = (snap?.positions ?? [])
    .filter((p) => Math.abs(p.netqty) > EPS)
    .map((p) => {
      const sym = naviaChartSym(p.exch, p.tsym)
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

  const pending: PendingItem[] = (snap?.orders ?? [])
    .filter((o) => o.ordno && !DONE.test(o.exchsts ?? ''))
    .map((o) => ({
      id: o.ordno!,
      sym: naviaChartSym(o.exch, o.tsym ?? ''),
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
    loading: !snap,
    error: snap?.error ?? '',
    empty: 'No positions, orders or trades.',
    confirmCancel: true
  }
}

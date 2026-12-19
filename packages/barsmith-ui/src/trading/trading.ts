import { useEffect, useState } from 'react'
import { visibleInterval } from '../data'
import { create } from 'zustand'
import {
  market,
  naviaAccount,
  naviaOrderMargin,
  naviaPlaceOrder,
  naviaPositions,
  upstoxCall,
  upstoxPlaceOrder
} from '@barsmith/data-adapters'
import { getBroker, listBrokers } from '@barsmith/data-adapters'
import { getTrader, isIndianSym, registerTrader } from './brokerTraders'
import { loadKv, saveKv } from '../data/storage'
import { ordersChanged } from './shared'
import { emptyPaper, fill, tick } from './paperEngine'
import { tradeToast } from './tradeToasts'
import { firePriceToast } from '../alerts/toastEvents'
import { DEFAULTS, useTradeSettings } from './tradeSettings'
import type { PaperState, Side } from './paperEngine'
import type { OrderRules } from './orderRules'

const KEY = 'paperTrading'
const META_KEY = 'paperAccounts'

/** One paper account of the user; every account has its own positions, orders, history and starting capital. */
export interface PaperAccountMeta {
  id: string
  name: string
  // shown like a broker account number
  number: string
  capital?: number
}
interface AccountsMeta {
  accounts: PaperAccountMeta[]
  activeId: string
}
const MAIN: PaperAccountMeta = { id: 'main', name: 'Account 1', number: '10000001' }
// the first account keeps the original storage key, so existing trades stay where they were
const stateKey = (id: string) => (id === 'main' ? KEY : KEY + ':' + id)
// state of every account; the shown one is TradingState.paper
const states: Record<string, PaperState> = {}
import { useChartPrice } from './chartPrice'
const POLL_MS = 3000
// bumped when a paper account that is not shown changes (device sync watches it)
let rev = 0
export const paperRev = (): number => rev

/** Every paper account with its positions, orders and history, for device sync. Never contains broker tokens. */
export function exportPaper(): {
  accounts: PaperAccountMeta[]
  states: Record<string, PaperState>
} {
  const s = useTrading.getState()
  return { accounts: s.accounts, states: { ...states, [s.activeId]: s.paper } }
}

/** Device sync: merge adds accounts this device lacks, replace takes the other device's accounts. */
export function importPaper(
  d: { accounts?: PaperAccountMeta[]; states?: Record<string, PaperState> },
  merge: boolean
): void {
  const s = useTrading.getState()
  if (!s.loaded || !Array.isArray(d.accounts) || d.accounts.length === 0 || !d.states) return
  states[s.activeId] = s.paper
  const incoming = d.accounts.filter((a) => a && typeof a.id === 'string')
  let accounts: PaperAccountMeta[]
  if (merge) {
    const have = new Set(s.accounts.map((a) => a.id))
    const add = incoming.filter((a) => !have.has(a.id))
    for (const a of add) states[a.id] = d.states[a.id] ?? emptyPaper()
    accounts = [...s.accounts, ...add]
  } else {
    accounts = incoming
    for (const a of accounts) states[a.id] = d.states[a.id] ?? emptyPaper()
    for (const id of Object.keys(states)) if (!accounts.some((a) => a.id === id)) delete states[id]
  }
  const activeId = accounts.some((a) => a.id === s.activeId) ? s.activeId : accounts[0].id
  useTrading.setState({ accounts, activeId, paper: states[activeId] ?? emptyPaper() })
  void saveKv(META_KEY, { accounts, activeId })
  for (const a of accounts) void saveKv(stateKey(a.id), states[a.id])
}

export type OrderType = 'MARKET' | 'LIMIT' | 'STOP'

export interface Ticket {
  sym: string
  side: Side
  type: OrderType
  qty: number
  price?: number
  sl?: number
  tp?: number
  product: 'I' | 'D'
  // set when the ticket edits this waiting paper order instead of creating a new one
  orderId?: string
}

interface TradingState {
  // never persisted: every page load starts in paper mode
  mode: 'paper' | 'live'
  loaded: boolean
  paper: PaperState
  // ticket being edited; TradeLines draws and drags its levels
  draft: Ticket | null
  setMode: (mode: 'paper' | 'live') => void
  // which connected broker is the live account when several are connected
  broker: Broker
  setBroker: (broker: Broker) => void
  setDraft: (draft: Ticket | null) => void
  update: (fn: (s: PaperState) => PaperState) => void
  accounts: PaperAccountMeta[]
  activeId: string
  // opens a new paper account with its own capital and switches to it
  openAccount: (name: string, capital: number) => string
  // removes an account with its positions, orders and history; the last one cannot be removed
  removeAccount: (id: string) => void
  switchAccount: (id: string) => void
}

export const useTrading = create<TradingState>((set, get) => ({
  mode: 'paper',
  loaded: false,
  paper: emptyPaper(),
  accounts: [MAIN],
  activeId: MAIN.id,
  draft: null,
  setMode: (mode) => set({ mode }),
  broker: listBrokers()[0]?.id ?? '',
  setBroker: (broker) => set({ broker }),
  setDraft: (draft) => set({ draft }),
  switchAccount: (id) => {
    const s = get()
    const acc = s.accounts.find((a) => a.id === id)
    if (!s.loaded || !acc || id === s.activeId) return
    states[s.activeId] = s.paper
    // remember the capital of the account being left (the first one has none stored until now)
    const { capital } = useTradeSettings.getState()
    const accounts = s.accounts.map((a) => (a.id === s.activeId ? { ...a, capital } : a))
    set({ accounts, activeId: id, paper: states[id] ?? emptyPaper(), draft: null })
    void saveKv(META_KEY, { accounts, activeId: id })
    // the balance shown everywhere comes from the capital setting: point it at this account
    useTradeSettings.getState().set({ capital: acc.capital ?? DEFAULTS.capital })
  },
  openAccount: (name, capital) => {
    if (!get().loaded) return ''
    const id = Date.now().toString(36)
    const accounts = get().accounts
    const acc: PaperAccountMeta = {
      id,
      name: name.trim() || 'Account ' + (accounts.length + 1),
      number: String(10000000 + Math.floor(Math.random() * 89999999)),
      capital: capital > 0 ? capital : DEFAULTS.capital
    }
    states[id] = emptyPaper()
    set({ accounts: [...accounts, acc] })
    get().switchAccount(id)
    return id
  },
  removeAccount: (id) => {
    const s = get()
    if (s.accounts.length < 2 || !s.accounts.some((a) => a.id === id)) return
    if (id === s.activeId) get().switchAccount(s.accounts.find((a) => a.id !== id)!.id)
    const accounts = get().accounts.filter((a) => a.id !== id)
    delete states[id]
    set({ accounts })
    void saveKv(META_KEY, { accounts, activeId: get().activeId })
    void saveKv(stateKey(id), undefined)
  },
  update: (fn) => {
    // before the stored account is read, a write would overwrite it
    if (!get().loaded) return
    const paper = fn(get().paper)
    if (paper === get().paper) return
    set({ paper })
    states[get().activeId] = paper
    void saveKv(stateKey(get().activeId), paper)
  }
}))

void (async () => {
  const meta = await loadKv<AccountsMeta>(META_KEY, { accounts: [MAIN], activeId: MAIN.id })
  const accounts = meta.accounts?.length ? meta.accounts : [MAIN]
  const activeId = accounts.some((a) => a.id === meta.activeId) ? meta.activeId : accounts[0].id
  await Promise.all(
    accounts.map(async (a) => {
      states[a.id] = await loadKv<PaperState>(stateKey(a.id), emptyPaper())
    })
  )
  useTrading.setState({ accounts, activeId, paper: states[activeId], loaded: true })
})()

// deposit / withdraw and the settings dialog change the capital: keep it on the shown account
useTradeSettings.subscribe((s, prev) => {
  if (s.capital === prev.capital) return
  const { accounts, activeId, loaded } = useTrading.getState()
  if (!loaded) return
  const next = accounts.map((a) => (a.id === activeId ? { ...a, capital: s.capital } : a))
  useTrading.setState({ accounts: next })
  void saveKv(META_KEY, { accounts: next, activeId })
})

const typeName = (t: OrderType) => (t === 'MARKET' ? 'Market' : t === 'LIMIT' ? 'Limit' : 'Stop')

// toasts for what one price update did: resting orders filled, positions closed by stop loss / target
function reportFills(before: PaperState, after: PaperState): void {
  for (const o of before.orders) {
    if (after.orders.some((x) => x.id === o.id)) continue
    tradeToast({
      kind: 'executed',
      title: typeName(o.type) + ' order executed on',
      symbol: o.sym,
      side: o.side,
      detail: o.qty + ' at ' + o.price
    })
  }
  for (const [sym, p] of Object.entries(before.positions)) {
    if (after.positions[sym]) continue
    tradeToast({
      kind: 'executed',
      title: 'Position closed on',
      symbol: sym,
      side: p.qty > 0 ? 'SELL' : 'BUY',
      detail: String(Math.abs(p.qty))
    })
  }
}

// crypto.randomUUID only exists in secure contexts: on a phone opened by LAN http it is undefined and threw here
const newId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2)

/** What the demo account answers for an order, in the shape the live brokers answer: the margin it needs at the demo leverage and the margin left (no charges are simulated). The part that closes a held position needs none. */
export function paperMargin(t: Ticket, ltp: number): BrokerMargin {
  const { paper } = useTrading.getState()
  const { capital, leverage } = useTradeSettings.getState()
  const lev = leverage >= 1 ? leverage : 1
  const price = t.type === 'MARKET' ? ltp : Number(t.price)
  const used = Object.values(paper.positions).reduce((a, x) => a + Math.abs(x.qty) * x.avg, 0) / lev
  const pos = paper.positions[t.sym]
  const signed = t.side === 'BUY' ? t.qty : -t.qty
  const closes =
    pos && Math.sign(pos.qty) !== Math.sign(signed) ? Math.min(Math.abs(pos.qty), t.qty) : 0
  return {
    required: ((t.qty - closes) * price) / lev,
    available: Math.max(0, capital + paper.realized - used),
    charges: 0
  }
}

/** Why the demo account refuses this order (the broker's 'Not enough margin'), or null when it accepts it. */
export function paperReject(t: Ticket, ltp: number): string | null {
  const m = paperMargin(t, ltp)
  const r2 = (n: number) => Math.round(n * 100) / 100
  return m.required > m.available + 1e-9
    ? 'Not enough margin: needs ' + r2(m.required) + ', available ' + r2(m.available)
    : null
}

/** Places a demo order; false when the account refused it (a toast says why). */
export function placePaper(t: Ticket, ltp: number): boolean {
  if (!useTrading.getState().loaded) return false
  const why = paperReject(t, ltp)
  if (why) {
    firePriceToast('Order rejected · ' + why, t.sym)
    return false
  }
  useTrading.getState().update((s) => {
    if (t.type === 'MARKET') return fill(s, t.sym, t.side, t.qty, ltp, t.sl, t.tp)
    const order = {
      id: newId(),
      sym: t.sym,
      side: t.side,
      type: t.type,
      qty: t.qty,
      price: t.price!,
      sl: t.sl,
      tp: t.tp
    }
    // a marketable limit fills on this price
    return tick({ ...s, orders: [...s.orders, order] }, t.sym, ltp)
  })
  const resting =
    t.type !== 'MARKET' &&
    (t.price! - ltp) * (t.side === 'BUY' ? 1 : -1) * (t.type === 'LIMIT' ? 1 : -1) < 0
  tradeToast({
    kind: resting ? 'placed' : 'executed',
    title: typeName(t.type) + (resting ? ' order placed on' : ' order executed on'),
    symbol: t.sym,
    side: t.side,
    detail: t.qty + ' at ' + (resting ? t.price : ltp)
  })
  return true
}

/** Latest price of one instrument, polled. null until the first reply for this id. */
export function usePrice(id: string | null): number | null {
  const [last, setLast] = useState<{ id: string; price: number } | null>(null)
  const chart = useChartPrice(id)
  useEffect(() => {
    if (!id) return
    const ctl = new AbortController()
    const load = async () => {
      try {
        const q = (await market.quotes([id], ctl.signal))[id]
        if (q && !ctl.signal.aborted) setLast({ id, price: q.price })
      } catch {
        // offline or not connected: drop the price so nothing trades on a stale one
        if (!ctl.signal.aborted) setLast(null)
      }
    }
    void load()
    const stop = visibleInterval(() => void load(), POLL_MS)
    return () => {
      ctl.abort()
      stop()
    }
  }, [id])
  return chart ?? (last && last.id === id ? last.price : null)
}

/** Realized P&L of an account that is not the shown one (the shown one is TradingState.paper). */
export const storedRealized = (id: string): number => states[id]?.realized ?? 0

// symbols of one account that need prices: resting orders, stop losses and targets
const watched = (paper: PaperState): string[] => [
  ...paper.orders.map((o) => o.sym),
  ...Object.entries(paper.positions)
    .filter(([, p]) => p.sl !== undefined || p.tp !== undefined)
    .map(([sym]) => sym)
]

/** Feeds prices to every paper account, shown or not, so its orders, stop losses and targets still trigger. */
export function usePaperTicker(): void {
  const paper = useTrading((s) => s.paper)
  const accounts = useTrading((s) => s.accounts)
  const activeId = useTrading((s) => s.activeId)
  const key = [
    ...new Set(
      accounts.flatMap((a) => watched(a.id === activeId ? paper : (states[a.id] ?? emptyPaper())))
    )
  ]
    .sort()
    .join(',')
  useEffect(() => {
    if (!key) return
    const ids = key.split(',')
    const ctl = new AbortController()
    const load = async () => {
      try {
        const q = await market.quotes(ids, ctl.signal)
        if (ctl.signal.aborted) return
        const now = useTrading.getState()
        for (const { id: accId } of now.accounts) {
          const shown = accId === now.activeId
          const before = shown ? now.paper : states[accId]
          if (!before) continue
          const after = ids.reduce((s, id) => (q[id] ? tick(s, id, q[id].price) : s), before)
          if (after === before) continue
          if (shown) now.update(() => after)
          else {
            states[accId] = after
            rev++
            void saveKv(stateKey(accId), after)
          }
          reportFills(before, after)
        }
      } catch {
        // retried on the next poll
      }
    }
    void load()
    const stop = visibleInterval(() => void load(), POLL_MS)
    return () => {
      ctl.abort()
      stop()
    }
  }, [key])
}

// ---- Upstox (real orders) ----

/** Instrument key when this chart symbol can be traded on Upstox, else null. */
function upstoxKey(sym: string): string | null {
  if (!sym.startsWith('upstox:')) return null
  const key = sym.slice(7)
  return key.split('|')[0].endsWith('_INDEX') ? null : key
}

/** Navia contract of a chart symbol: only NSE equity ('yahoo:RVNL.NS' = NSE 'RVNL-EQ'); BSE series suffixes vary. */
function naviaTarget(sym: string): { exch: string; tsym: string } | null {
  const m = /^(?:navia:([A-Z0-9&_]+)-EQ(?::\d+)?)$/.exec(sym)
  return m ? { exch: 'NSE', tsym: m[1] + '-EQ' } : null
}

export type Broker = string
export const brokerName = (b: string | null | undefined): string => (b && getBroker(b)?.name) || ''

/** A broker that can trade: connected, and for Upstox not a data-only Analytics Token. */
export const brokerUsable = (b: Broker): boolean => getBroker(b)?.usable() ?? false

/** Any registered broker with a usable login. */
export const anyBrokerUsable = (): boolean => listBrokers().some((b) => b.usable())

/** The live broker: the picked one when it is usable, else the other usable one, else null. */
export function pickBroker(pref: Broker): Broker | null {
  if (brokerUsable(pref)) return pref
  return listBrokers().find((b) => b.usable())?.id ?? null
}

/** pickBroker with the broker picked in the account panel. */
export const liveBrokerNow = (): Broker | null => pickBroker(useTrading.getState().broker)

/** Broker of a chart symbol ('navia:' / 'upstox:'), else the one picked in the account panel. */
function brokerOfSym(sym: string): Broker | null {
  const own = getBroker(sym.slice(0, Math.max(0, sym.indexOf(':'))))
  return own ? own.id : liveBrokerNow()
}

/** False when orders of the broker behind this symbol carry no stop loss or target. */
export const exitsAllowed = (sym: string): boolean => {
  const b = getBroker(sym.slice(0, Math.max(0, sym.indexOf(':'))))
  return b ? b.exits : true
}

/** Key of the symbol for the live broker (the one picked in the account panel), else null. */
export function tradeKey(sym: string): string | null {
  return getTrader(liveBrokerNow())?.key(sym) ?? null
}

interface NaviaMargin {
  required: number
  available: number
  charges: number
}

/** Margin Navia asks for this ticket, the margin available and the charges (GetOrderMargin); null when it cannot be asked. */
async function naviaMargin(t: Ticket, ltp: number): Promise<NaviaMargin | null> {
  const target = naviaTarget(t.sym)
  const a = naviaAccount()
  if (!target || !a) return null
  const r = await naviaOrderMargin({
    ...a,
    exch: target.exch,
    tsym: target.tsym,
    qty: String(t.qty),
    trantype: t.side === 'BUY' ? 'Buy' : 'Sell',
    prc: t.type === 'LIMIT' || t.type === 'STOP' ? Number(t.price) : ltp,
    prd: t.product === 'I' ? 'MIS' : 'CNC',
    prctyp: 'Limit'
  }).then(
    (x) =>
      x.ResponceDataObject as unknown as {
        ordermargin?: number
        AvailableMargin?: number
        charges?: number
      } | null,
    () => null
  )
  if (!r || r.ordermargin === undefined || r.AvailableMargin === undefined) return null
  return { required: r.ordermargin, available: r.AvailableMargin, charges: r.charges ?? 0 }
}

export type BrokerMargin = NaviaMargin

/** Margin and charges Upstox quotes for this ticket (charges/margin + charges/brokerage), the available margin from funds; null when it cannot be asked. */
async function upstoxMargin(t: Ticket, ltp: number): Promise<BrokerMargin | null> {
  const key = upstoxKey(t.sym)
  if (!key) return null
  const price = t.type === 'LIMIT' || t.type === 'STOP' ? Number(t.price) : ltp
  try {
    const [m, b, f] = await Promise.all([
      upstoxCall<{ data?: { required_margin?: number; final_margin?: number } }>('margin', {
        body: {
          instruments: [
            {
              instrument_key: key,
              quantity: t.qty,
              transaction_type: t.side,
              product: t.product
            }
          ]
        }
      }),
      upstoxCall<{ data?: { charges?: { total?: number } } }>('brokerage', {
        query: {
          instrument_token: key,
          quantity: t.qty,
          product: t.product,
          transaction_type: t.side,
          price
        }
      }).catch(() => null),
      upstoxCall<{ data?: Record<string, any> }>('funds')
    ])
    const required = m.data?.final_margin ?? m.data?.required_margin
    const d = f.data ?? {}
    const available = d.available_margin ?? d.equity?.available_margin
    if (required === undefined || available === undefined) return null
    return {
      required: Number(required),
      available: Number(available),
      charges: Number(b?.data?.charges?.total ?? 0)
    }
  } catch {
    return null
  }
}

/** Margin, available margin and charges of the live broker for this ticket (one shape for every broker). */
export function brokerMargin(t: Ticket, ltp: number): Promise<BrokerMargin | null> {
  const tr = getTrader(liveBrokerNow())
  return tr ? tr.margin(t, ltp) : Promise.resolve(null)
}

async function placeNavia(t: Ticket, ltp: number): Promise<void> {
  const target = naviaTarget(t.sym)
  const a = naviaAccount()
  if (!target || !a) throw new Error('Open an NSE stock and log in to Navia to trade live')
  if (t.sl !== undefined || t.tp !== undefined)
    throw new Error('Navia orders here have no stop loss or target: send a plain order')
  const prd = t.product === 'I' ? 'MIS' : 'CNC'
  // an order that closes an open position of the same product is flagged like the web client does (IsSquareOff)
  const held = await naviaPositions().then(
    (p) => p.find((x) => x.tsym === target.tsym && x.prd === prd),
    () => undefined
  )
  const square =
    !!held &&
    held.netqty !== 0 &&
    held.netqty > 0 !== (t.side === 'BUY') &&
    t.qty <= Math.abs(held.netqty)
  // margin check before sending (a failed check does not block the order)
  if (!square) {
    const m = await naviaMargin(t, ltp)
    if (m && m.required > m.available)
      throw new Error('Not enough margin: needs ' + m.required + ', available ' + m.available)
  }
  const r = await naviaPlaceOrder({
    IsSquareOff: square,
    ...a,
    exch: target.exch,
    tsym: target.tsym,
    qty: t.qty,
    trantype: t.side === 'BUY' ? 'Buy' : 'Sell',
    prc: t.type === 'LIMIT' ? String(t.price) : '0',
    trgprc: t.type === 'STOP' ? String(t.price) : '0',
    prd: t.product === 'I' ? 'MIS' : 'CNC',
    prctyp: t.type === 'MARKET' ? 'MARKET' : t.type === 'LIMIT' ? 'LIMIT' : 'SL_M',
    segment: 'EQ',
    ext_remarks: 'External remarks'
  })
  if (r.Status && r.Status.toUpperCase() !== 'OK') throw new Error(r.Message ?? 'Order rejected')
}

// Indian exchanges take prices in multiples of the tick (0.05 on most stocks, 0.01 on some): a multiple of 0.05 is valid for both, so it is the floor; a provider that reports a larger tick wins
const INDIA_TICK = 0.05
function liveTick(sym: string): number {
  const reported = market.tickSize(sym)
  return isIndianSym(sym) ? Math.max(INDIA_TICK, reported) : reported
}

/** Order limits of an instrument: what its provider reports, else one unit and the default tick. */
export function useOrderRules(sym: string): OrderRules {
  const [got, setGot] = useState<{ sym: string; info: Awaited<ReturnType<typeof market.info>> }>()
  useEffect(() => {
    let off = false
    void market.info(sym).then(
      (info) => {
        if (!off) setGot({ sym, info })
      },
      // offline or not connected: the defaults stay
      () => undefined
    )
    return () => {
      off = true
    }
  }, [sym])
  const i = got?.sym === sym ? got.info : null
  return {
    tick: liveTick(sym),
    lot: i?.lotSize ?? 1,
    maxQty: i?.freezeQty,
    minPrice: i?.minPrice,
    maxPrice: i?.maxPrice
  }
}

/** A price on the tick grid of its instrument (nearest tick). */
export function snapPrice(sym: string, price: number): number {
  const tick = liveTick(sym)
  return Math.round(Math.round(price / tick) * tick * 1e6) / 1e6
}

/** The price a menu shows: on the tick grid for Indian symbols; others stay as read, since their tick may be unknown. */
export function menuPrice(sym: string, price: number): number {
  return isIndianSym(sym) ? snapPrice(sym, price) : price
}

/** The ticket with its entry price, stop loss and target on the tick grid, so the broker does not reject it. */
export function snapTicket(t: Ticket): Ticket {
  const s = (v: number | undefined) =>
    v === undefined || !Number.isFinite(v) ? v : snapPrice(t.sym, v)
  return { ...t, price: s(t.price), sl: s(t.sl), tp: s(t.tp) }
}

/** Sends a real order. With stop loss or target it is a GTT order (executes as LIMIT), else a regular v3 order. */
export async function placeLive(ticket: Ticket, ltp: number): Promise<void> {
  const t = snapTicket(ticket)
  const tr = getTrader(brokerOfSym(t.sym))
  if (!tr) throw new Error('Log in to a broker to trade live')
  await tr.place(t, ltp)
  // the account data (and the chart arrows) are asked again now, not by a timer
  ordersChanged()
}

async function sendUpstox(t: Ticket, ltp: number): Promise<void> {
  const key = upstoxKey(t.sym)
  if (!key) throw new Error('Open an Upstox stock, future or option to trade live')
  if (t.sl === undefined && t.tp === undefined) {
    await upstoxPlaceOrder({
      instrument_token: key,
      quantity: t.qty,
      transaction_type: t.side,
      product: t.product,
      order_type: t.type === 'STOP' ? 'SL-M' : t.type,
      price: t.type === 'LIMIT' ? t.price : 0,
      trigger_price: t.type === 'STOP' ? t.price : 0
    })
    return
  }
  const rules = [
    {
      strategy: 'ENTRY',
      trigger_type: t.type === 'STOP' ? (t.side === 'BUY' ? 'ABOVE' : 'BELOW') : 'IMMEDIATE',
      trigger_price: t.type === 'MARKET' ? ltp : t.price!
    },
    ...(t.tp !== undefined
      ? [{ strategy: 'TARGET', trigger_type: 'IMMEDIATE', trigger_price: t.tp }]
      : []),
    ...(t.sl !== undefined
      ? [{ strategy: 'STOPLOSS', trigger_type: 'IMMEDIATE', trigger_price: t.sl }]
      : [])
  ]
  await upstoxCall('placeGtt', {
    body: {
      type: 'MULTIPLE',
      quantity: t.qty,
      product: t.product,
      instrument_token: key,
      transaction_type: t.side,
      rules
    }
  })
}

export interface LiveRow {
  id: string
  kind: 'order' | 'gtt' | 'position'
  text: string
}
registerTrader({
  id: 'upstox',
  indian: true,
  key: upstoxKey,
  margin: upstoxMargin,
  place: async (t, ltp) => {
    // same pre-check as Navia: a failed margin read does not block the order
    const m = await upstoxMargin(t, ltp)
    if (m && m.required > m.available)
      throw new Error('Not enough margin: needs ' + m.required + ', available ' + m.available)
    await sendUpstox(t, ltp)
  },
  rows: (key) => liveRows(key)
})

registerTrader({
  id: 'navia',
  indian: true,
  key: (sym) => naviaTarget(sym)?.tsym ?? null,
  margin: naviaMargin,
  place: placeNavia
})

interface LiveJson {
  data?: Array<{
    order_id?: string
    gtt_order_id?: string
    instrument_token: string
    trading_symbol?: string
    tradingsymbol?: string
    transaction_type?: string
    quantity: number
    price?: number
    trigger_price?: number
    average_price?: number
    pnl?: number
    status?: string
    rules?: Array<{ strategy: string; trigger_price: number; status?: string }>
  }>
}

const DONE = /complete|rejected|cancel/i

/** Open positions, working orders and live GTT orders of one instrument, or of the whole account without a key. */
export async function liveRows(key?: string): Promise<LiveRow[]> {
  const [pos, orders, gtt] = await Promise.all([
    upstoxCall<LiveJson>('positions'),
    upstoxCall<LiveJson>('orderBook'),
    upstoxCall<LiveJson>('gttOrders')
  ])
  const mine = (j: LiveJson) => (j.data ?? []).filter((x) => !key || x.instrument_token === key)
  const name = (x: NonNullable<LiveJson['data']>[number]) =>
    key ? '' : (x.trading_symbol ?? x.tradingsymbol ?? x.instrument_token) + ' · '
  return [
    ...mine(pos)
      .filter((p) => p.quantity !== 0)
      .map((p, i) => ({
        id: 'pos' + i,
        kind: 'position' as const,
        text: name(p) + 'Position ' + p.quantity + ' @ ' + p.average_price + ' · P&L ' + p.pnl
      })),
    ...mine(orders)
      .filter((o) => !DONE.test(o.status ?? ''))
      .map((o) => ({
        id: o.order_id!,
        kind: 'order' as const,
        text:
          name(o) +
          o.transaction_type +
          ' ' +
          o.quantity +
          ' @ ' +
          (o.price || o.trigger_price || 'market') +
          ' · ' +
          o.status
      })),
    ...mine(gtt)
      .filter((g) =>
        g.rules?.some((r) => !/completed|cancelled|failed|expired/i.test(r.status ?? ''))
      )
      .map((g) => ({
        id: g.gtt_order_id!,
        kind: 'gtt' as const,
        text:
          name(g) +
          'GTT ' +
          g.quantity +
          ' · ' +
          g.rules!.map((r) => r.strategy + ' ' + r.trigger_price).join(', ')
      }))
  ]
}

export async function cancelLive(row: LiveRow): Promise<void> {
  if (row.kind === 'order') await upstoxCall('cancelOrder', { query: { order_id: row.id } })
  if (row.kind === 'gtt') await upstoxCall('cancelGtt', { body: { gtt_order_id: row.id } })
  ordersChanged()
}

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { formatPrice } from '@barsmith/chart-engine'
import {
  getCredential,
  listBrokers,
  onCredentialChange,
  parseInstrument
} from '@barsmith/data-adapters'
import { useOrders } from '../trading/ordersStore'
import { liveBrokerNow } from '../trading/trading'
import { onForget } from '../trading/shared'
import { Modal } from './Modal'
import { OrderPanel } from './OrderPanel'
import { useGrowOnly } from './useGrowOnly'
import { tradeToast } from '../trading/tradeToasts'
import { firePriceToast } from './AlertToasts'
import { useStore } from '../state/store'
import { levelError } from '../trading/paperEngine'
import { useTradeSettings } from '../trading/tradeSettings'
import type { Side } from '../trading/paperEngine'
import {
  cancelLive,
  liveRows,
  placeLive,
  placePaper,
  paperReject,
  snapTicket,
  tradeKey,
  brokerName,
  exitsAllowed,
  usePaperTicker,
  useOrderRules,
  usePrice,
  useTrading
} from '../trading/trading'
import { ruleError } from '../trading/orderRules'
import type { OrderRules } from '../trading/orderRules'
import type { LiveRow, OrderType, Ticket } from '../trading/trading'

const muted = 'text-[color:var(--c-muted)]'
// changes whenever a broker login is added, removed or switched
const logins = () =>
  listBrokers()
    .map((b) => getCredential(b.id) ?? '')
    .join('|')
const fg = 'text-[color:var(--c-fg)]'
const line = 'border-[color:var(--c-border)]'
const round = (n: number) => Math.round(n * 100) / 100

export const OPEN_ORDER_EVENT = 'barsmith:open-order'

// a limit / stop at the market fills at once: start it just on the waiting side
function restingPrice(
  side: Side,
  type: OrderType,
  price: number | undefined,
  ltp: number | null
): number | undefined {
  if (type === 'MARKET' || ltp === null) return price
  const dir = (side === 'BUY' ? 1 : -1) * (type === 'LIMIT' ? 1 : -1)
  if (price !== undefined && (ltp - price) * dir > 0) return price
  return round(ltp * (1 - 0.001 * dir))
}

function check(t: Ticket, ltp: number | null, live: boolean, rules: OrderRules): string | null {
  if (ltp === null) return 'Waiting for a price'
  if (!(t.qty > 0) || (live && !Number.isInteger(t.qty)))
    return live ? 'Quantity must be a whole number' : 'Enter a quantity'
  if (t.type !== 'MARKET' && !(t.price! > 0)) return 'Enter a price'
  // exchange limits apply to Indian instruments; other demo symbols may trade fractions
  const broken = /^(upstox|navia):/.test(t.sym)
    ? ruleError(rules, t.qty, t.type === 'MARKET' ? undefined : t.price)
    : null
  if (broken) return broken
  if (t.type === 'STOP' && (t.price! - ltp) * (t.side === 'BUY' ? 1 : -1) <= 0)
    return 'Stop entry must be ' + (t.side === 'BUY' ? 'above' : 'below') + ' the market'
  return levelError(t.side, t.type === 'MARKET' ? ltp : t.price!, t.sl, t.tp)
}

/**
 * Sell / Buy launcher on the chart and the order panel (paper, or real orders through Upstox).
 * dock: side column element the panel is portaled into (null = not mounted yet), undefined = on the chart.
 */
export function TradeWidget({ symbol, dock }: { symbol: string; dock?: HTMLElement | null }) {
  usePaperTicker()
  const floatRef = useGrowOnly(true, 'calc(100% - 1rem)')
  const tradable = !!parseInstrument(symbol)
  const replaying = useStore((s) => s.replay.active || s.replay.picking)
  const ltp = usePrice(tradable ? symbol : null)
  const { mode, draft, setDraft, paper, loaded } = useTrading()
  const [qty, setQty] = useState(() => String(useTradeSettings.getState().qty))
  const [confirm, setConfirm] = useState<{ ticket: Ticket; ltp: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [rows, setRows] = useState<LiveRow[]>([])
  const [cancel, setCancel] = useState<LiveRow | null>(null)

  const loginKey = useSyncExternalStore(onCredentialChange, logins)
  const pickedBroker = useTrading((s) => s.broker)
  const imported = useOrders((s) => s.imported && s.all.length > 0)
  const live = mode === 'live'
  const key = tradeKey(symbol)
  const ticket = draft && draft.sym === symbol ? draft : null
  const rules = useOrderRules(symbol)

  // a contract traded in lots starts at one lot, not at the default quantity
  useEffect(() => {
    const d = useTrading.getState().draft
    if (d && d.sym === symbol && rules.lot > 1 && d.qty < rules.lot)
      setDraft({ ...d, qty: rules.lot })
  }, [symbol, rules.lot, !!ticket, setDraft])

  useEffect(() => {
    setDraft(null)
    setConfirm(null)
    setCancel(null)
    setRows([])
    setMsg('')
  }, [symbol, mode, loginKey, pickedBroker, imported, setDraft])

  const refresh = useCallback(async () => {
    if (!live || !key || liveBrokerNow() !== 'upstox') return
    try {
      setRows(await liveRows(key))
    } catch (e) {
      setMsg((e as Error).message)
    }
  }, [live, key])
  useEffect(() => {
    void refresh()
    // asked once, then again only when an order was placed or cancelled
    return onForget(() => void refresh())
  }, [refresh])

  // the right rail button opens the panel through this event
  const openRef = useRef<(side?: Side) => void>(() => {})
  useEffect(() => {
    const onOpen = (e: Event) => openRef.current((e as CustomEvent<Side | undefined>).detail)
    window.addEventListener(OPEN_ORDER_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_ORDER_EVENT, onOpen)
  }, [])

  // the panel has no close button: Esc closes it (not while a confirmation is up)
  const closable = !!ticket && !confirm && !cancel
  useEffect(() => {
    if (!closable) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setDraft(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closable, setDraft])

  const open = (side: Side) => {
    setMsg('')
    setDraft({
      sym: symbol,
      side,
      type: ticket?.type ?? 'MARKET',
      qty: Number(qty),
      price: restingPrice(
        side,
        ticket?.type ?? 'MARKET',
        ticket?.price ?? (ltp === null ? undefined : round(ltp)),
        ltp
      ),
      sl: undefined,
      tp: undefined,
      product: ticket?.product ?? useTradeSettings.getState().product
    })
  }
  openRef.current = (side) =>
    tradable && !replaying && !imported
      ? open(side ?? 'BUY')
      : firePriceToast(
          imported
            ? 'An imported report is shown: pick a demo or real account to trade'
            : 'Trading is not available for this symbol or during replay',
          symbol
        )
  if (!tradable || replaying) return null
  const patch = (p: Partial<Ticket>) => ticket && setDraft({ ...ticket, ...p })
  const error = ticket ? check(ticket, ltp, live, rules) : null
  const blocked = imported
    ? 'An imported report is shown: pick a demo or real account to trade'
    : live && !key
      ? 'Open an Upstox stock or contract (or an NSE stock for Navia) to trade live'
      : live && !liveBrokerNow()
        ? 'Connect a broker in Integrations'
        : !live && !loaded
          ? 'Loading paper account'
          : null

  const submit = () => {
    if (!ticket || ltp === null || error || blocked) return
    if (live) return setConfirm({ ticket: snapTicket(ticket), ltp })
    // the demo account refuses an order its margin cannot carry, like a broker
    const why = paperReject(ticket, ltp)
    if (why) return setMsg(why)
    if (ticket.orderId) {
      // it may have filled while the panel was open: placing it again would double the trade
      if (!paper.orders.some((o) => o.id === ticket.orderId)) {
        firePriceToast('That order is no longer waiting', symbol)
        return setDraft(null)
      }
      useTrading
        .getState()
        .update((s) => ({ ...s, orders: s.orders.filter((o) => o.id !== ticket.orderId) }))
    }
    if (placePaper(ticket, ltp)) setDraft(null)
  }
  // sends exactly what the confirmation showed
  const send = async () => {
    if (!confirm || busy) return
    setBusy(true)
    try {
      await placeLive(confirm.ticket, confirm.ltp)
      tradeToast({
        kind: 'placed',
        title: 'Order sent to your broker for',
        symbol,
        side: confirm.ticket.side,
        detail: confirm.ticket.qty + ' ' + confirm.ticket.type.toLowerCase()
      })
      setMsg('Order sent. Check its status below.')
      setDraft(null)
    } catch (e) {
      setMsg(
        (e as Error).message +
          ' (check your ' +
          brokerName(liveBrokerNow()) +
          ' order book before retrying)'
      )
    }
    setBusy(false)
    setConfirm(null)
    void refresh()
  }
  const drop = async () => {
    if (!cancel) return
    try {
      await cancelLive(cancel)
      tradeToast({ kind: 'cancelled', title: 'Cancel request sent for', symbol })
    } catch (e) {
      setMsg((e as Error).message)
    }
    setCancel(null)
    void refresh()
  }

  const toggleLevel = (k: 'sl' | 'tp') => {
    // the size field asks for a stop in its risk modes: a live Navia order cannot carry one
    if (!ticket || ltp === null || (live && !exitsAllowed(symbol))) return
    const ref = ticket.type === 'MARKET' ? ltp : (ticket.price ?? ltp)
    const away = (k === 'sl' ? -0.01 : 0.01) * (ticket.side === 'BUY' ? 1 : -1)
    patch({ [k]: ticket[k] === undefined ? round(ref * (1 + away)) : undefined })
  }
  const name = parseInstrument(symbol)?.symbol ?? symbol
  // positions are listed in the account panel, not here
  const liveOrders = rows.filter((r) => r.kind !== 'position')
  const hasExtras = !!(liveOrders.length > 0 || msg)

  // live order rows: shown under the launcher and at the bottom of the panel
  const extras = hasExtras && (
    <div className={'flex flex-col gap-2 text-[11px] ' + fg}>
      {live &&
        liveOrders.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-2 font-mono">
            <span className="min-w-0 break-words">{r.text}</span>
            <button
              type="button"
              title="Cancel order"
              onClick={() => setCancel(r)}
              className={muted}
            >
              ✕
            </button>
          </div>
        ))}
      {msg && <p className={muted}>{msg}</p>}
    </div>
  )

  const panel = ticket && (
    <OrderPanel
      docked={dock !== undefined}
      name={name}
      sym={symbol}
      ticket={ticket}
      ltp={ltp}
      live={live}
      patch={patch}
      setQty={setQty}
      toggleLevel={toggleLevel}
      onSubmit={submit}
      blocked={blocked}
      error={error}
      extras={extras}
    />
  )

  return (
    <div
      className="pointer-events-none absolute inset-0 z-30"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!ticket && live && hasExtras && (
        <div className="pointer-events-auto absolute right-2 top-2 flex flex-col items-end gap-1">
          <div
            className={
              'max-h-[50vh] w-60 overflow-y-auto scroll-area rounded-lg border bg-[color:var(--c-bg)] p-2 ' +
              line
            }
          >
            {extras}
          </div>
        </div>
      )}

      {dock === undefined
        ? panel && (
            <div
              ref={floatRef}
              className="pointer-events-auto absolute right-2 top-2 flex max-h-[calc(100%-1rem)] flex-col items-end"
            >
              {panel}
            </div>
          )
        : dock &&
          panel &&
          createPortal(
            // portal events bubble through the React tree: keep them away from the chart handlers
            <div
              className="flex min-h-0 flex-1 flex-col"
              onPointerDown={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {panel}
            </div>,
            dock
          )}

      {confirm && (
        <Modal
          title="Place real order?"
          onClose={() => setConfirm(null)}
          onCancel={() => setConfirm(null)}
          onOk={() => void send()}
          okLabel={busy ? 'Sending...' : 'Send to ' + brokerName(liveBrokerNow())}
          okDisabled={busy}
          danger
          align="center"
        >
          <div className="space-y-1 text-sm text-[color:var(--c-fg)]">
            <p className="font-semibold">
              {confirm.ticket.side} {confirm.ticket.qty} {parseInstrument(symbol)?.symbol}
            </p>
            <p>
              {confirm.ticket.type}
              {confirm.ticket.type !== 'MARKET' && ' at ' + confirm.ticket.price} ·{' '}
              {confirm.ticket.product === 'I' ? 'Intraday' : 'Delivery'} · last{' '}
              {formatPrice(confirm.ltp)}
            </p>
            {confirm.ticket.sl !== undefined && <p>Stop loss {confirm.ticket.sl}</p>}
            {confirm.ticket.tp !== undefined && <p>Target {confirm.ticket.tp}</p>}
            {(confirm.ticket.sl !== undefined || confirm.ticket.tp !== undefined) && (
              <p className={muted}>
                Sent as a GTT order: it executes as a limit order, so it can stay unfilled if the
                price moves away
                {confirm.ticket.type === 'MARKET' ? ' (entry limit = ' + confirm.ltp + ')' : ''}.
              </p>
            )}
            <p className={muted}>This uses real money.</p>
          </div>
        </Modal>
      )}
      {cancel && (
        <Modal
          title="Cancel this order?"
          onClose={() => setCancel(null)}
          onCancel={() => setCancel(null)}
          cancelLabel="Keep"
          onOk={() => void drop()}
          okLabel="Cancel order"
          danger
          align="center"
        >
          <p className="text-sm text-[color:var(--c-fg)]">{cancel.text}</p>
        </Modal>
      )}
    </div>
  )
}

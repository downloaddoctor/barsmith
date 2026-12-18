import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { stepKeys, TextField } from './Field'
import { SizeField } from './SizeField'
import { isIndianSym } from '../trading/brokerTraders'
import { liveBrokerNow, snapPrice, useOrderRules, useTrading } from '../trading/trading'
import { useAdapter } from '../trading/tradingLayer'
import { estimateCharges } from '../trading/orderRules'
import type { Segment } from '../trading/orderRules'
import { instrumentLabel } from '@barsmith/data-adapters'
import type { BrokerMargin } from '../trading/trading'
import { useTradeSettings } from '../trading/tradeSettings'
import type { OrderType, Ticket } from '../trading/trading'
import type { Side } from '../trading/paperEngine'

// the quote feed carries a single last price (no bid / ask), so buy and sell are the same price
const SPREAD = 0
const TYPES: OrderType[] = ['MARKET', 'LIMIT', 'STOP']
const FIELD =
  'flex h-[34px] items-center gap-2 rounded-lg border border-[color:var(--c-border)] bg-[color:var(--c-bg)] px-3 text-sm text-[color:var(--c-strong)] transition-colors focus-within:border-[color:var(--side)]'
const INNER =
  'min-w-0 flex-1 !h-auto !border-0 !bg-transparent !px-0 text-sm font-medium !outline-none'
const LABEL = 'flex items-center gap-1 text-[13px] text-[color:var(--c-fg2)]'

const round2 = (n: number) => Math.round(n * 100) / 100
const num = (v: string) => (v === '' ? NaN : Number(v))
const fmt = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sideColor = (s: Side) => (s === 'BUY' ? 'var(--c-accent)' : 'var(--c-down)')

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className="relative h-[22px] w-10 shrink-0 rounded-full transition-colors duration-200"
      style={{ background: on ? 'var(--side)' : 'var(--c-border2)' }}
    >
      <span
        className="absolute top-[3px] h-4 w-4 rounded-full transition-all duration-200"
        style={{
          left: on ? 21 : 3,
          background: on ? 'var(--c-on-accent)' : 'var(--c-bg)'
        }}
      />
    </button>
  )
}

interface Props {
  name: string
  sym: string
  ticket: Ticket
  ltp: number | null
  live: boolean
  patch: (p: Partial<Ticket>) => void
  setQty: (v: string) => void
  toggleLevel: (k: 'sl' | 'tp') => void
  onSubmit: () => void
  blocked: string | null
  error: string | null
  extras: ReactNode
  // fills the side column; false = floating card on the chart (full screen)
  docked: boolean
}

/** The order panel. Tiles, switches and the button follow the chosen side. Esc closes it (TradeWidget). */
export function OrderPanel(p: Props) {
  const { ticket, ltp, live } = p
  const paper = useTrading((s) => s.paper)
  const capital = useTradeSettings((s) => s.capital)
  const leverage = useTradeSettings((s) => s.leverage)
  const [exitsOpen, setExitsOpen] = useState(true)
  const [ticksFirst, setTicksFirst] = useState({ tp: false, sl: false })

  const side = ticket.side
  const color = sideColor(side)
  const indian = isIndianSym(p.sym)
  const ccy = indian ? 'INR' : 'USD'
  const rules = useOrderRules(p.sym)
  // Navia stock orders carry no stop loss / target
  const adapter = useAdapter()
  const noExits = !adapter.exits(p.sym)
  const derivative = /^upstox:(NSE|BSE)_FO\|/.test(p.sym)
  const option = derivative && /(\b|\d)(CE|PE)\b/.test(instrumentLabel(p.sym))
  // the rates are NSE / BSE ones: none for commodity and currency contracts
  const rated = indian && !/^upstox:(MCX|NCD|BCD|NSE_COM)/.test(p.sym)
  const segment: Segment = derivative
    ? option
      ? 'option'
      : 'future'
    : ticket.product === 'I'
      ? 'intraday'
      : 'delivery'
  const brokerage = useTradeSettings((s) => s.brokerage)
  const whole = live || indian
  const ref = ticket.type === 'MARKET' ? ltp : (ticket.price ?? null)
  const qty = ticket.qty
  // live orders are sized without leverage: the broker decides the margin
  const lev = live ? 1 : leverage
  const used = Object.values(paper.positions).reduce((a, x) => a + Math.abs(x.qty) * x.avg, 0) / lev
  const available = Math.max(0, capital + paper.realized - used)
  const value = ref !== null && Number.isFinite(qty) ? qty * ref : null
  const margin = value !== null ? value / lev : null
  const share = margin !== null && available > 0 ? (margin * 100) / available : 0
  const pct = Math.min(100, Math.round(share))
  const over = !live && margin !== null && margin > available
  const typeIdx = TYPES.indexOf(ticket.type)

  // the live broker tells the margin and charges of this exact order: asked again shortly after every change
  const [brokerMargin, setBrokerMargin] = useState<BrokerMargin | null>(null)
  const askMargin = (!live || liveBrokerNow() !== null) && ref !== null && qty > 0
  useEffect(() => {
    if (!askMargin || ref === null) {
      setBrokerMargin(null)
      return
    }
    let stale = false
    const id = setTimeout(() => {
      void adapter.margin(ticket, ref).then((m) => {
        if (!stale) setBrokerMargin(m)
      })
    }, 400)
    return () => {
      stale = true
      clearTimeout(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    askMargin,
    ticket.sym,
    ticket.side,
    ticket.type,
    ticket.qty,
    ticket.price,
    ticket.product,
    ref,
    paper,
    capital,
    leverage
  ])
  const brokerOver = !!brokerMargin && brokerMargin.required > brokerMargin.available

  // the broker's own figure wins; the demo account simulates none, so it shows the estimate
  const estimate =
    rated && !(live && brokerMargin) && value !== null
      ? estimateCharges(segment, side, value, brokerage)
      : null

  const setQ = (n: number) => {
    // whole lots only, rounded down
    const q = indian && rules.lot > 1 ? Math.floor(n / rules.lot) * rules.lot : n
    p.setQty(String(q))
    p.patch({ qty: q })
  }
  const fromMargin = (m: number) => {
    if (!ref || !(m >= 0)) return
    const q = (m * lev) / ref
    // rounded down so 100% never exceeds the available margin
    setQ(whole ? Math.floor(q) : Math.floor(q * 1000 + 1e-6) / 1000)
  }
  const ticksOf = (k: 'sl' | 'tp') => {
    const v = ticket[k]
    return v === undefined || ref === null ? '' : String(Math.round(Math.abs(v - ref) / rules.tick))
  }
  const setTicks = (k: 'sl' | 'tp', t: number) => {
    if (ref === null || !(t >= 0)) return
    const away = (k === 'sl' ? -1 : 1) * (side === 'BUY' ? 1 : -1)
    p.patch({ [k]: snapPrice(p.sym, ref + away * t * rules.tick) })
  }

  // what the exits are worth at this size, and their ratio
  const reward =
    ticket.tp !== undefined && ref !== null && Number.isFinite(qty)
      ? Math.abs(ticket.tp - ref) * qty
      : null
  const risk =
    ticket.sl !== undefined && ref !== null && Number.isFinite(qty)
      ? Math.abs(ref - ticket.sl) * qty
      : null
  const ratio = reward !== null && risk !== null && risk > 0 ? reward / risk : null

  const tile = (s: Side) => {
    const on = side === s
    const c = sideColor(s)
    return (
      <button
        key={s}
        type="button"
        aria-pressed={on}
        onClick={() => p.patch({ side: s })}
        className={
          'relative px-4 pb-1.5 pt-1.5 transition-colors duration-200 ' +
          (s === 'BUY' ? 'text-end' : 'text-start')
        }
        style={{
          background: on ? 'color-mix(in srgb, ' + c + ' 55%, var(--c-bg))' : 'var(--c-raised)',
          color: on ? c : 'var(--c-fg2)'
        }}
      >
        <span className="block text-sm font-bold">{s === 'BUY' ? 'Buy' : 'Sell'}</span>
        <span className="mt-0.5 block text-[15px] font-medium transition-colors">
          {ltp === null ? '...' : fmt(ltp)}
        </span>
        {on && <span className="absolute inset-x-0 bottom-0 h-[2px]" style={{ background: c }} />}
      </button>
    )
  }

  const level = (k: 'tp' | 'sl') => {
    const on = ticket[k] !== undefined
    const flipped = ticksFirst[k]
    const box =
      '!h-auto w-full min-w-0 !border-0 !bg-transparent !px-2 !text-sm font-medium !outline-none'
    const priceBox = (
      <TextField
        key="price"
        className={box + (flipped ? ' text-end' : '')}
        inputMode="decimal"
        aria-label={k === 'tp' ? 'Take profit price' : 'Stop loss price'}
        disabled={!on}
        value={Number.isFinite(ticket[k]) ? String(ticket[k]) : ''}
        onChange={(e) => p.patch({ [k]: num(e.target.value) })}
        onKeyDown={stepKeys(
          String(ticket[k] ?? ''),
          rules.tick,
          (v) => p.patch({ [k]: num(v) }),
          true
        )}
      />
    )
    const ticksBox = (
      <div key="ticks" className="flex min-w-0 items-center">
        <TextField
          className={box + (flipped ? '' : ' text-end')}
          inputMode="numeric"
          aria-label={k === 'tp' ? 'Take profit ticks' : 'Stop loss ticks'}
          disabled={!on}
          value={ticksOf(k)}
          onKeyDown={stepKeys(ticksOf(k), 1, (v) => setTicks(k, num(v)))}
          onChange={(e) => setTicks(k, num(e.target.value))}
        />
        <span className="shrink-0 pe-2 text-[13px] text-[color:var(--c-fg2)]">ticks</span>
      </div>
    )
    return (
      <div key={k}>
        <div className="mb-2 flex items-center justify-between">
          <span className={LABEL}>
            {k === 'tp' ? 'Take profit price' : 'Stop loss price'}
            <Icon name="chevron-down" size={14} />
          </span>
          <Toggle
            on={on}
            onClick={() => p.toggleLevel(k)}
            label={k === 'tp' ? 'Take profit' : 'Stop loss'}
          />
        </div>
        <div
          className="grid h-[38px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-0.5 rounded-lg border border-[color:var(--c-border)] bg-[color:var(--c-bg)] px-1 text-[color:var(--c-strong)] transition-[opacity,border-color] focus-within:border-[color:var(--c-accent)]"
          style={{ opacity: on ? 1 : 0.55 }}
        >
          {flipped ? ticksBox : priceBox}
          <button
            type="button"
            title="Swap"
            aria-label="Swap price and ticks"
            onClick={() => setTicksFirst((v) => ({ ...v, [k]: !v[k] }))}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)]"
          >
            <Icon name="arrow-left-right" size={16} />
          </button>
          {flipped ? priceBox : ticksBox}
        </div>
      </div>
    )
  }

  const submitLabel = (live ? 'Review ' : '') + (side === 'BUY' ? 'Buy' : 'Sell')

  return (
    <div
      role="dialog"
      aria-label={'Order ' + p.name}
      className={
        'flex flex-col overflow-hidden bg-[color:var(--c-bg)] ' +
        (p.docked
          ? 'min-h-0 w-full flex-1'
          : 'max-h-full w-[313px] grow rounded-xl border border-[color:var(--c-border)] op-shadow-panel')
      }
      style={{ ['--side' as string]: color }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto scroll-area px-4 pb-4 pt-3.5">
        <div className="relative grid shrink-0 grid-cols-2 overflow-hidden rounded-lg">
          {tile('SELL')}
          {tile('BUY')}
          <span
            title="Spread: ask minus bid"
            className="absolute left-1/2 top-2 z-[var(--z-chart-base)] -translate-x-1/2 rounded-md border border-[color:var(--c-border)] bg-[color:var(--c-bg)] px-2 py-0.5 font-mono text-[11px] text-[color:var(--c-strong)]"
          >
            {fmt(SPREAD)}
          </span>
        </div>

        <div>
          <div className="relative grid grid-cols-3">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() =>
                  p.patch({
                    type: t,
                    price:
                      t === 'MARKET'
                        ? ticket.price
                        : (ticket.price ?? (ltp ? round2(ltp) : undefined))
                  })
                }
                className="py-1.5 text-center text-sm font-semibold transition-colors"
                style={{ color: ticket.type === t ? 'var(--c-strong)' : 'var(--c-fg2)' }}
              >
                {t[0] + t.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <div className="relative mt-1 h-[3px] rounded-full bg-[color:var(--c-border2)]">
            <span
              className="absolute inset-y-0 w-1/3 rounded-full transition-transform duration-200 ease-out"
              style={{
                background: 'var(--c-strong)',
                transform: 'translateX(' + typeIdx * 100 + '%)'
              }}
            />
          </div>
        </div>

        {ticket.type !== 'MARKET' && (
          <div>
            <div className={LABEL + ' mb-2'}>
              {ticket.type === 'LIMIT' ? 'Limit price' : 'Stop price'}
            </div>
            <div className={FIELD}>
              <TextField
                className={INNER}
                inputMode="decimal"
                value={Number.isFinite(ticket.price) ? String(ticket.price) : ''}
                onChange={(e) => p.patch({ price: num(e.target.value) })}
                onKeyDown={stepKeys(
                  String(ticket.price ?? ''),
                  rules.tick,
                  (v) => p.patch({ price: num(v) }),
                  true
                )}
              />
              <button
                type="button"
                title="Use the market price"
                disabled={ltp === null}
                onClick={() => ltp !== null && p.patch({ price: round2(ltp) })}
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[color:var(--c-fg2)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)] disabled:opacity-40"
              >
                Last
              </button>
            </div>
          </div>
        )}

        <SizeField
          ccy={ccy}
          qty={qty}
          price={ref}
          sl={ticket.sl}
          lev={lev}
          available={available}
          live={live}
          whole={whole}
          step={indian ? rules.lot : 1}
          over={over}
          onQty={setQ}
          onUnitsText={(v) => {
            p.setQty(v)
            p.patch({ qty: num(v) })
          }}
          onNeedStop={() => p.toggleLevel('sl')}
        />

        {!live && (
          <div className="flex items-center gap-4">
            <div className="relative h-5 flex-1">
              <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[color:var(--c-border2)]" />
              <div
                className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full transition-[width] duration-150"
                style={{ width: pct + '%', background: 'var(--c-strong)' }}
              />
              {[0, 25, 50, 75, 100].map((s) => (
                <span
                  key={s}
                  className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                  style={{
                    left: s + '%',
                    background: s <= pct ? 'var(--c-strong)' : 'var(--c-bg)',
                    borderColor: s <= pct ? 'var(--c-strong)' : 'var(--c-border2)'
                  }}
                />
              ))}
              <span
                className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-[color:var(--c-bg)] transition-[left] duration-150"
                style={{ left: pct + '%', borderColor: 'var(--c-strong)' }}
              />
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={pct}
                aria-label="Share of available margin"
                onChange={(e) => fromMargin((available * Number(e.target.value)) / 100)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>
            <span className="flex h-8 w-14 shrink-0 items-center justify-center rounded-md bg-[color:var(--c-raised)] text-sm text-[color:var(--c-strong)]">
              {pct}%
            </span>
          </div>
        )}

        {live && (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[color:var(--c-raised)] p-1">
            {(['I', 'D'] as const).map((pr) => (
              <button
                key={pr}
                type="button"
                onClick={() => p.patch({ product: pr })}
                className={
                  'rounded-md py-1.5 text-xs font-semibold transition-colors ' +
                  (ticket.product === pr
                    ? 'bg-[color:var(--c-border2)] text-[color:var(--c-strong)]'
                    : 'text-[color:var(--c-fg2)]')
                }
              >
                {pr === 'I' ? 'Intraday' : derivative ? 'Carry forward' : 'Delivery'}
              </button>
            ))}
          </div>
        )}

        {brokerMargin && (
          <div className="space-y-1 rounded-lg bg-[color:var(--c-raised)] px-3 py-2 text-[13px]">
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[color:var(--c-fg2)]">Margin required</span>
                <span style={{ color: brokerOver ? 'var(--c-down)' : 'var(--c-strong)' }}>
                  {fmt(brokerMargin.required)}{' '}
                  <span className="text-[10px] text-[color:var(--c-muted)]">{ccy}</span>
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[color:var(--c-fg2)]">Available margin</span>
                <span className="text-[color:var(--c-strong)]">
                  {fmt(brokerMargin.available)}{' '}
                  <span className="text-[10px] text-[color:var(--c-muted)]">{ccy}</span>
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[color:var(--c-fg2)]">Charges</span>
                <span className="text-[color:var(--c-strong)]">{fmt(brokerMargin.charges)}</span>
              </div>
            </>
          </div>
        )}

        <div className="space-y-1 rounded-lg bg-[color:var(--c-raised)] px-3 py-2 text-[13px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[color:var(--c-fg2)]">
              Trade value{!live && ' (' + lev + 'x)'}
            </span>
            <span className="text-[color:var(--c-strong)]">
              {value === null ? '-' : fmt(value)}{' '}
              <span className="text-[10px] text-[color:var(--c-muted)]">{ccy}</span>
            </span>
          </div>
          {!live && !brokerMargin && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[color:var(--c-fg2)]">Available margin</span>
              <span style={{ color: over ? 'var(--c-down)' : 'var(--c-strong)' }}>
                {fmt(available)}{' '}
                <span className="text-[10px] text-[color:var(--c-muted)]">{ccy}</span>
              </span>
            </div>
          )}
          {estimate !== null && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[color:var(--c-fg2)]">Charges (estimate)</span>
              <span className="text-[color:var(--c-strong)]">{fmt(estimate)}</span>
            </div>
          )}
          {indian && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[color:var(--c-fg2)]">Tick / lot / max qty</span>
              <span className="text-[color:var(--c-strong)]">
                {rules.tick} / {rules.lot} / {rules.maxQty ?? '-'}
              </span>
            </div>
          )}
          {reward !== null && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[color:var(--c-fg2)]">Target gain</span>
              <span style={{ color: 'var(--c-up)' }}>+{fmt(reward)}</span>
            </div>
          )}
          {risk !== null && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[color:var(--c-fg2)]">Max loss</span>
              <span style={{ color: 'var(--c-down)' }}>-{fmt(risk)}</span>
            </div>
          )}
          {ratio !== null && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[color:var(--c-fg2)]">Risk / reward</span>
              <span className="text-[color:var(--c-strong)]">1 : {round2(ratio)}</span>
            </div>
          )}
        </div>

        <div hidden={noExits}>
          <button
            type="button"
            aria-expanded={exitsOpen}
            onClick={() => setExitsOpen((v) => !v)}
            className="flex w-full items-center justify-between text-sm font-bold text-[color:var(--c-strong)]"
          >
            Exits
            <Icon
              name="chevron-up"
              size={16}
              className="transition-transform duration-200"
              style={{ transform: exitsOpen ? undefined : 'rotate(180deg)' }}
            />
          </button>
          <div
            className="grid transition-[grid-template-rows] duration-200 ease-out"
            style={{ gridTemplateRows: exitsOpen ? '1fr' : '0fr' }}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="space-y-3.5 pt-3.5">
                {(['tp', 'sl'] as const).map((k) => level(k))}
              </div>
            </div>
          </div>
        </div>

        {(p.blocked || p.error || over) && (
          <p className="text-xs" style={{ color: 'var(--c-down)' }}>
            {p.blocked ?? p.error ?? 'Not enough available margin'}
          </p>
        )}
        <button
          type="button"
          disabled={!!(p.blocked || p.error || brokerOver)}
          onClick={p.onSubmit}
          className="flex w-full shrink-0 flex-col items-center justify-center rounded-lg py-2.5 text-center text-[color:var(--c-on-accent)] transition-[background-color,opacity,transform] duration-200 active:scale-[0.99] disabled:opacity-40"
          style={{ background: color }}
        >
          <span className="block text-base font-bold">{submitLabel}</span>
          <span className="block text-xs font-semibold">
            {Number.isFinite(qty) ? qty : '-'} {p.name} {ticket.type}
          </span>
        </button>
        {p.extras}
      </div>
    </div>
  )
}

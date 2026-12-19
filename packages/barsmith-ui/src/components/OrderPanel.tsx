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
  'flex h-[38px] items-center gap-2 rounded-lg border border-border bg-bg px-3 text-sm text-strong transition-colors focus-within:border-[color:var(--side)]'
const INNER =
  'min-w-0 flex-1 !h-auto !border-0 !bg-transparent !px-0 text-sm font-medium !outline-none'
const LABEL = 'flex items-center gap-1.5 text-[13px] text-fg2'
const CARD = 'space-y-1.5 rounded-xl border border-border bg-raised px-3 py-2.5 text-[13px]'

const round2 = (n: number) => Math.round(n * 100) / 100
const num = (v: string) => (v === '' ? NaN : Number(v))
const fmt = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sideColor = (s: Side) => (s === 'BUY' ? 'var(--color-accent)' : 'var(--color-down)')
const mix = (c: string, pct: number, into = 'transparent') =>
  'color-mix(in srgb, ' + c + ' ' + pct + '%, ' + into + ')'

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className="relative h-[22px] w-10 shrink-0 rounded-full transition-colors duration-200"
      style={{ background: on ? 'var(--side)' : 'var(--color-border2)' }}
    >
      <span
        className="absolute top-[3px] h-4 w-4 rounded-full transition-all duration-200"
        style={{
          left: on ? 21 : 3,
          background: on ? 'var(--color-on-accent)' : 'var(--color-bg)'
        }}
      />
    </button>
  )
}

function Row({
  label,
  value,
  unit,
  color,
  strong
}: {
  label: string
  value: string
  unit?: string
  color?: string
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-fg2">{label}</span>
      <span
        className={'tabular-nums ' + (strong ? 'text-sm font-semibold' : '') + ' text-strong'}
        style={color ? { color } : undefined}
      >
        {value}
        {unit && <span className="ms-1 text-[10px] text-muted">{unit}</span>}
      </span>
    </div>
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

/** The order panel. Header with the last price, side tiles, order type tabs, size, one summary card, exits and a pinned submit button. Esc closes it (TradeWidget). */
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
  const derivative = /^upstox:(NSE|BSE)_FO[|]/.test(p.sym)
  const option =
    derivative && /(?:^|[^A-Za-z_])(CE|PE)(?![A-Za-z0-9_])/.test(instrumentLabel(p.sym))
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
  // switching direction mirrors the exits around the entry, so they stay on the right side
  const pickSide = (s: Side) => {
    if (s === side) return
    const flip = (v: number | undefined) =>
      v === undefined || ref === null || !Number.isFinite(v) ? v : snapPrice(p.sym, 2 * ref - v)
    p.patch({ side: s, sl: flip(ticket.sl), tp: flip(ticket.tp) })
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
        onClick={() => pickSide(s)}
        className={
          'relative px-4 py-2 transition-colors duration-200 ' +
          (s === 'BUY' ? 'text-end' : 'text-start')
        }
        style={{
          background: on ? mix(c, 55, 'var(--color-bg)') : 'var(--color-raised)',
          color: on ? 'var(--color-on-accent)' : 'var(--color-fg2)'
        }}
      >
        <span className="block text-xs font-bold uppercase tracking-wide opacity-80">
          {s === 'BUY' ? 'Buy' : 'Sell'}
        </span>
        <span className="mt-0.5 block text-[15px] font-semibold tabular-nums">
          {ltp === null ? '...' : fmt(ltp)}
        </span>
        {on && <span className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: c }} />}
      </button>
    )
  }

  const level = (k: 'tp' | 'sl') => {
    const on = ticket[k] !== undefined
    const flipped = ticksFirst[k]
    const dot = k === 'tp' ? 'var(--color-up)' : 'var(--color-orange)'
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
        <span className="shrink-0 pe-2 text-[13px] text-fg2">ticks</span>
      </div>
    )
    return (
      <div key={k}>
        <div className="mb-2 flex items-center justify-between">
          <span className={LABEL}>
            <span className="h-2 w-2 rounded-full" style={{ background: dot }} />
            {k === 'tp' ? 'Take profit' : 'Stop loss'}
          </span>
          <Toggle
            on={on}
            onClick={() => p.toggleLevel(k)}
            label={k === 'tp' ? 'Take profit' : 'Stop loss'}
          />
        </div>
        <div
          className="grid h-[38px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-0.5 rounded-lg border bg-bg px-1 text-strong transition-[opacity,border-color] focus-within:border-[color:var(--side)]"
          style={{
            opacity: on ? 1 : 0.5,
            borderColor: on ? mix(dot, 45, 'var(--color-border)') : 'var(--color-border)'
          }}
        >
          {flipped ? ticksBox : priceBox}
          <button
            type="button"
            title="Swap"
            aria-label="Swap price and ticks"
            onClick={() => setTicksFirst((v) => ({ ...v, [k]: !v[k] }))}
            className="icon-btn h-7 w-7 text-muted hover:text-strong"
          >
            <Icon name="arrow-left-right" size={16} />
          </button>
          {flipped ? priceBox : ticksBox}
        </div>
      </div>
    )
  }

  const submitLabel = (live ? 'Review ' : '') + (side === 'BUY' ? 'Buy' : 'Sell')
  const problem = p.blocked ?? p.error ?? (over ? 'Not enough available margin' : null)
  const rr = ratio === null ? null : Math.min(100, (1 / (1 + ratio)) * 100)

  return (
    <div
      role="dialog"
      aria-label={'Order ' + p.name}
      className={
        'flex flex-col overflow-hidden bg-bg ' +
        (p.docked
          ? 'min-h-0 w-full flex-1'
          : 'max-h-full w-[313px] grow rounded-xl border border-border op-shadow-panel')
      }
      style={{ ['--side' as string]: color }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scroll-area px-4 pb-4 pt-3.5">
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-bold text-strong">{p.name}</span>
            <span
              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
              style={{
                background: live ? mix('var(--color-down)', 18) : mix('var(--color-accent)', 18),
                color: live ? 'var(--color-down)' : 'var(--color-accent)'
              }}
            >
              {live ? 'Live' : 'Demo'}
            </span>
          </div>
          <span className="shrink-0 text-[11px] text-muted">
            Spread{' '}
            <span className="font-mono text-strong" title="Ask minus bid">
              {fmt(SPREAD)}
            </span>
          </span>
        </div>

        <div className="grid shrink-0 grid-cols-2 overflow-hidden rounded-xl">
          {tile('SELL')}
          {tile('BUY')}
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
                style={{ color: ticket.type === t ? 'var(--color-strong)' : 'var(--color-fg2)' }}
              >
                {t[0] + t.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <div className="relative mt-1 h-[3px] rounded-full bg-border2">
            <span
              className="absolute inset-y-0 w-1/3 rounded-full transition-transform duration-200 ease-out"
              style={{
                background: color,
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
                className="shrink-0 rounded-md bg-raised px-2 py-0.5 text-[11px] font-semibold text-fg2 hover:bg-border hover:text-strong disabled:opacity-40"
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
          <div className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="group relative h-7 flex-1 touch-none">
                <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-border2" />
                <div
                  className="absolute left-0 top-1/2 h-2 -translate-y-1/2 rounded-full"
                  style={{
                    width: pct + '%',
                    background: 'linear-gradient(90deg, ' + mix(color, 35) + ', ' + color + ')'
                  }}
                />
                {[25, 50, 75].map((s) => (
                  <span
                    key={s}
                    className="absolute top-1/2 h-2 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-bg/70"
                    style={{ left: s + '%' }}
                  />
                ))}
                <span
                  className="pointer-events-none absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-bg shadow-md transition-transform duration-150 group-hover:scale-110 group-active:scale-125"
                  style={{
                    left: 'clamp(10px, ' + pct + '%, calc(100% - 10px))',
                    borderColor: color,
                    boxShadow: '0 0 0 4px ' + mix(color, 18)
                  }}
                />
                <span
                  className="pointer-events-none absolute -top-5 -translate-x-1/2 rounded bg-strong px-1.5 py-0.5 text-[10px] font-semibold text-bg opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-active:opacity-100"
                  style={{ left: 'clamp(14px, ' + pct + '%, calc(100% - 14px))' }}
                >
                  {pct}%
                </span>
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
              <span
                className="flex h-8 w-14 shrink-0 items-center justify-center rounded-md bg-raised text-sm font-semibold tabular-nums"
                style={{ color: over ? 'var(--color-down)' : 'var(--color-strong)' }}
              >
                {pct}%
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[25, 50, 75, 100].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => fromMargin((available * s) / 100)}
                  className="rounded-md py-1 text-xs font-semibold transition-colors"
                  style={{
                    background:
                      pct === s ? mix(color, 25, 'var(--color-bg)') : 'var(--color-raised)',
                    color: pct === s ? color : 'var(--color-fg2)'
                  }}
                >
                  {s}%
                </button>
              ))}
            </div>
          </div>
        )}

        {live && (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-raised p-1">
            {(['I', 'D'] as const).map((pr) => (
              <button
                key={pr}
                type="button"
                onClick={() => p.patch({ product: pr })}
                className={
                  'rounded-md py-1.5 text-xs font-semibold transition-colors ' +
                  (ticket.product === pr ? 'bg-border2 text-strong' : 'text-fg2')
                }
              >
                {pr === 'I' ? 'Intraday' : derivative ? 'Carry forward' : 'Delivery'}
              </button>
            ))}
          </div>
        )}

        <div className={CARD}>
          <Row
            label={'Trade value' + (live ? '' : ' (' + lev + 'x)')}
            value={value === null ? '-' : fmt(value)}
            unit={ccy}
            strong
          />
          {brokerMargin && (
            <>
              <Row
                label="Margin required"
                value={fmt(brokerMargin.required)}
                unit={ccy}
                color={brokerOver ? 'var(--color-down)' : undefined}
              />
              <Row label="Available margin" value={fmt(brokerMargin.available)} unit={ccy} />
              <Row label="Charges" value={fmt(brokerMargin.charges)} />
            </>
          )}
          {!live && !brokerMargin && (
            <>
              <Row
                label="Margin required"
                value={margin === null ? '-' : fmt(margin)}
                unit={ccy}
                color={over ? 'var(--color-down)' : undefined}
              />
              <Row label="Available margin" value={fmt(available)} unit={ccy} />
            </>
          )}
          {estimate !== null && <Row label="Charges (estimate)" value={fmt(estimate)} />}
          {indian && (
            <Row
              label="Tick / lot / max qty"
              value={rules.tick + ' / ' + rules.lot + ' / ' + (rules.maxQty ?? '-')}
            />
          )}
        </div>

        <div hidden={noExits}>
          <button
            type="button"
            aria-expanded={exitsOpen}
            onClick={() => setExitsOpen((v) => !v)}
            className="flex w-full items-center justify-between text-sm font-bold text-strong"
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
                {(reward !== null || risk !== null) && (
                  <div className={CARD}>
                    {reward !== null && (
                      <Row label="Target gain" value={'+' + fmt(reward)} color="var(--color-up)" />
                    )}
                    {risk !== null && (
                      <Row label="Max loss" value={'-' + fmt(risk)} color="var(--color-down)" />
                    )}
                    {rr !== null && ratio !== null && (
                      <div className="pt-1">
                        <div className="flex h-1.5 overflow-hidden rounded-full">
                          <span style={{ width: rr + '%', background: 'var(--color-orange)' }} />
                          <span className="flex-1" style={{ background: 'var(--color-up)' }} />
                        </div>
                        <div className="mt-1.5 flex justify-between text-fg2">
                          <span>Risk / reward</span>
                          <span className="font-semibold text-strong">1 : {round2(ratio)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {p.extras}
      </div>

      <div className="shrink-0 space-y-2 border-t border-border bg-bg px-4 py-3">
        {problem && (
          <p className="text-xs" style={{ color: 'var(--color-down)' }}>
            {problem}
          </p>
        )}
        <button
          type="button"
          disabled={!!(p.blocked || p.error || brokerOver)}
          onClick={p.onSubmit}
          className="flex w-full flex-col items-center justify-center rounded-xl py-2.5 text-center text-on-accent transition-[background-color,opacity,transform,filter] duration-200 hover:brightness-110 active:scale-[0.99] disabled:opacity-40"
          style={{ background: color }}
        >
          <span className="block text-base font-bold">{submitLabel}</span>
          <span className="block text-xs font-semibold">
            {Number.isFinite(qty) ? qty : '-'} {p.name} {ticket.type}
          </span>
        </button>
      </div>
    </div>
  )
}

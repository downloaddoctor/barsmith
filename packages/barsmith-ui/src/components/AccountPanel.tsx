import { useState, useSyncExternalStore } from 'react'
import { onCredentialChange } from '@barsmith/data-adapters'
import { GHOST_BTN, NumberField, TextField } from './Field'
import { logoutBrokerAccounts } from '../trading/brokerAccounts'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { AccountOrders, AccountPerformance } from './OrdersPanel'
import { AccountScope, useAccount } from '../trading/tradingLayer'
import type { FundsMove } from '../trading/accountCards'
import { amount, ccyOf } from './TradeCard'
import { Popup, PopupDivider, PopupHeader, PopupItem, PopupSection } from './Popup'
import { TradeSettingsDialog } from './TradeSettingsDialog'
import { OPEN_ORDER_EVENT } from './TradeWidget'
import { useAccountRows } from './useAccountRows'
import type { AccountRow } from './useAccountRows'
import type { Order } from '../trading/orders'
import { useOrders } from '../trading/ordersStore'
import { BROKER_NAMES, brokerUsable, useTrading } from '../trading/trading'
import { DEFAULTS } from '../trading/tradeSettings'

export const INTEGRATIONS_EVENT = 'barsmith:integrations'

// Upstox wins when both are connected (same rule as tradingLayer LiveScope)
const BROKERS = ['upstox', 'navia'] as const
const hasBroker = () => BROKERS.some((b) => brokerUsable(b))
const muted = 'text-[color:var(--c-muted)]'
const onCard = 'text-[color:var(--c-on-accent)]'
const soft = 'color-mix(in srgb, var(--c-on-accent) 70%, transparent)'
const glass = 'color-mix(in srgb, var(--c-on-accent) 18%, transparent)'
const money = (n: number) => (n < 0 ? '-' : '') + amount(Math.abs(n))

/** The trading hub: account card (switch account, Trade, Deposit / Withdraw) and the orders of the shown account. */
export function AccountPanel(p: { symbol: string; chartKey: string; onGo: (o: Order) => void }) {
  const mode = useTrading((s) => s.mode)
  const imported = useOrders((s) => s.imported && s.all.length > 0)
  const connected = useSyncExternalStore(onCredentialChange, hasBroker)
  const kind = imported ? 'imported' : mode === 'live' && connected ? 'live' : 'paper'
  return (
    <AccountScope kind={kind}>
      <AccountPanelBody {...p} />
    </AccountScope>
  )
}

function AccountPanelBody({
  symbol,
  chartKey,
  onGo
}: {
  symbol: string
  chartKey: string
  onGo: (o: Order) => void
}) {
  const [menu, setMenu] = useState(false)
  const [settings, setSettings] = useState(false)
  const [perf, setPerf] = useState(false)
  const [funds, setFunds] = useState<FundsMove | null>(null)
  const [value, setValue] = useState('')
  const [newKind, setNewKind] = useState(false)
  const [newAcc, setNewAcc] = useState(false)
  const [accName, setAccName] = useState('')
  const [accCap, setAccCap] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const connected = useSyncExternalStore(onCredentialChange, hasBroker)
  const setMode = useTrading((s) => s.setMode)
  const demoCount = useTrading((s) => s.accounts.length)
  const openAccount = useTrading((s) => s.openAccount)
  const rows = useAccountRows()
  const { card } = useAccount()

  const ccy = card.ccy ?? ccyOf(card.ccyFrom ?? symbol)
  const n = Number(value)
  const valid = n > 0 && (funds !== 'withdraw' || n <= (card.funds?.max ?? 0))
  const doomed = rows.find((r) => r.id === removing)
  const own = rows.filter((r) => r.kind !== 'imported')
  const reports = rows.filter((r) => r.kind === 'imported')

  const pick = (fn: () => void) => () => {
    setMenu(false)
    fn()
  }
  const openFunds = (f: FundsMove) => {
    setValue('')
    setFunds(f)
  }
  const applyFunds = () => {
    if (!funds || !valid) return
    card.funds?.apply(funds, n)
    setFunds(null)
  }

  const action = (label: string, icon: string, onClick: () => void, disabled: boolean) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={
        'flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium hover:brightness-125 disabled:cursor-default disabled:opacity-40 disabled:hover:brightness-100 ' +
        onCard
      }
      style={{ background: glass }}
    >
      <Icon name={icon} size={14} />
      {label}
    </button>
  )

  // one row of the switch popup, the same for every account
  const item = (r: AccountRow) => {
    const figure = r.active ? (card.figure ?? r.value) : r.value
    return (
      <PopupItem
        key={r.id}
        active={r.active}
        icon={
          <span
            className={
              'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ' +
              (r.active
                ? 'bg-[color:var(--c-accent)] text-[color:var(--c-on-accent)]'
                : 'bg-[color:var(--c-raised)] text-[color:var(--c-fg)]')
            }
          >
            {r.name.slice(0, 1).toUpperCase()}
          </span>
        }
        onClick={pick(r.select)}
        action={
          r.remove && (
            <button
              type="button"
              title="Remove account"
              onClick={pick(() => setRemoving(r.id))}
              className={
                'invisible group-focus-within:visible group-hover:visible max-md:visible hover:text-[color:var(--c-down)] ' +
                muted
              }
            >
              <Icon name="trash-2" size={14} />
            </button>
          )
        }
      >
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-tight">
            <span className="block truncate">{r.name}</span>
            <span className={'block truncate text-[10px] ' + muted}>{r.sub}</span>
          </span>
          {figure !== undefined && (
            <span className="shrink-0 font-mono text-[11px]">{money(figure)}</span>
          )}
        </span>
      </PopupItem>
    )
  }

  return (
    <div className="scroll-area flex min-h-0 flex-1 flex-col overflow-y-auto !py-0">
      <div className="shrink-0 px-3 pt-3">
        <div
          className="relative mx-auto w-full max-w-[22rem] overflow-hidden rounded-2xl p-4 shadow-md"
          style={{
            aspectRatio: '1.9 / 1',
            background:
              'linear-gradient(135deg, ' +
              card.tone +
              ' 0%, color-mix(in srgb, ' +
              card.tone +
              ' 55%, black) 100%)'
          }}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full"
            style={{ background: 'color-mix(in srgb, var(--c-on-accent) 10%, transparent)' }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-16 right-6 h-36 w-36 rounded-full"
            style={{ background: 'color-mix(in srgb, var(--c-on-accent) 7%, transparent)' }}
          />

          <div className="relative flex h-full flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 leading-tight">
                <div className={'truncate text-sm font-semibold ' + onCard}>{card.title}</div>
                <div className="truncate text-[11px]" style={{ color: soft }}>
                  {card.subtitle}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  className={'rounded-full px-2 py-0.5 text-[11px] font-semibold ' + onCard}
                  style={{ background: glass }}
                >
                  {card.badge}
                </span>
                <button
                  type="button"
                  title="Performance"
                  aria-label="Performance"
                  onClick={() => setPerf(true)}
                  className={
                    'flex h-6 w-6 items-center justify-center rounded-full hover:brightness-125 ' +
                    onCard
                  }
                  style={{ background: glass }}
                >
                  <Icon name="trending-up" size={13} />
                </button>
                <div className="relative">
                  <button
                    type="button"
                    title="Switch account"
                    aria-label="Switch account"
                    onClick={() => setMenu((v) => !v)}
                    className={
                      'flex h-6 w-6 items-center justify-center rounded-full hover:brightness-125 ' +
                      onCard
                    }
                    style={{ background: glass }}
                  >
                    <Icon name="shuffle" size={13} />
                  </button>
                  {menu && (
                    <Popup onClose={() => setMenu(false)} className="w-72">
                      <PopupHeader>
                        Switch account
                        <button
                          type="button"
                          onClick={pick(() => setNewKind(true))}
                          className="flex items-center gap-1 rounded-md bg-[color:var(--c-accent)] px-2 py-1 text-[11px] text-[color:var(--c-on-accent)] hover:brightness-125"
                        >
                          <Icon name="plus" size={12} />
                          New
                        </button>
                      </PopupHeader>
                      <PopupSection>Accounts</PopupSection>
                      {own.map(item)}
                      {reports.length > 0 && <PopupSection>Imported</PopupSection>}
                      {reports.map(item)}
                      <PopupDivider />
                      <div className="grid grid-cols-2">
                        <PopupItem
                          icon={<Icon name="upload" size={14} />}
                          onClick={pick(() =>
                            window.dispatchEvent(new Event('barsmith:import-orders'))
                          )}
                        >
                          Import orders
                        </PopupItem>
                        <PopupItem
                          icon={<Icon name="plus" size={14} />}
                          onClick={pick(() => window.dispatchEvent(new Event(INTEGRATIONS_EVENT)))}
                        >
                          Add broker
                        </PopupItem>
                        <PopupItem
                          icon={<Icon name="hexagon" size={14} />}
                          onClick={pick(() => setSettings(true))}
                        >
                          Settings
                        </PopupItem>
                        {connected && (
                          <PopupItem
                            icon={<Icon name="log-out" size={14} />}
                            className="text-[color:var(--c-down)]"
                            onClick={pick(() => {
                              setMode('paper')
                              logoutBrokerAccounts()
                            })}
                          >
                            Log out
                          </PopupItem>
                        )}
                      </div>
                    </Popup>
                  )}
                </div>
              </div>
            </div>

            <div className="min-w-0 text-start">
              <div className="text-[11px]" style={{ color: soft }}>
                {card.figureLabel}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className={'truncate font-mono text-2xl font-semibold ' + onCard}>
                  {card.figure === undefined ? '--' : money(card.figure)}
                </span>
                <span className="text-xs" style={{ color: soft }}>
                  {ccy}
                </span>
                {card.refresh && (
                  <button
                    type="button"
                    title="Refresh balance"
                    aria-label="Refresh balance"
                    onClick={() => card.refresh?.()}
                    className="flex items-center self-center rounded p-1 hover:brightness-125"
                    style={{ color: soft }}
                  >
                    <Icon name="refresh-cw" size={13} />
                  </button>
                )}
              </div>
              {newKind && (
                <Modal
                  title="New account"
                  onClose={() => setNewKind(false)}
                  width="w-80"
                  align="center"
                >
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      className={GHOST_BTN}
                      onClick={() => {
                        setNewKind(false)
                        setAccName('')
                        setAccCap(String(DEFAULTS.capital))
                        setNewAcc(true)
                      }}
                    >
                      Demo account
                    </button>
                    {BROKERS.map((b) => (
                      <button
                        key={b}
                        type="button"
                        className={GHOST_BTN}
                        onClick={() => {
                          setNewKind(false)
                          window.dispatchEvent(new Event(INTEGRATIONS_EVENT))
                        }}
                      >
                        {BROKER_NAMES[b]} account
                      </button>
                    ))}
                  </div>
                </Modal>
              )}
              {newAcc && (
                <Modal
                  title="Open demo account"
                  onClose={() => setNewAcc(false)}
                  onCancel={() => setNewAcc(false)}
                  onOk={() => {
                    useOrders.getState().setImported(false)
                    setMode('paper')
                    openAccount(accName, Number(accCap))
                    setNewAcc(false)
                  }}
                  okLabel="Open account"
                  okDisabled={!(Number(accCap) > 0)}
                  width="w-80"
                  align="center"
                  enterOk
                >
                  <label className="mb-3 block">
                    <span className={'mb-1 block text-xs ' + muted}>Account name</span>
                    <TextField
                      className="w-full"
                      placeholder={'Account ' + (demoCount + 1)}
                      value={accName}
                      onChange={(e) => setAccName(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className={'mb-1 block text-xs ' + muted}>Starting capital ({ccy})</span>
                    <NumberField
                      className="w-full"
                      min={0}
                      value={accCap}
                      onChange={(e) => setAccCap(e.target.value)}
                    />
                  </label>
                </Modal>
              )}
              {doomed && (
                <Modal
                  title="Remove account"
                  onClose={() => setRemoving(null)}
                  onCancel={() => setRemoving(null)}
                  onOk={() => {
                    doomed.remove?.()
                    setRemoving(null)
                  }}
                  okLabel="Remove"
                  danger
                  width="w-80"
                  align="center"
                >
                  <p className="text-sm text-[color:var(--c-fg)]">
                    {doomed.name} will be removed with its positions, orders and trade history. This
                    cannot be undone.
                  </p>
                </Modal>
              )}
            </div>

            <div className="flex justify-end gap-1.5">
              {action(
                'Trade',
                'circle-dollar-sign',
                () => window.dispatchEvent(new Event(OPEN_ORDER_EVENT)),
                !card.canTrade
              )}
              {action('Deposit', 'arrow-down', () => openFunds('deposit'), !card.funds)}
              {action('Withdraw', 'arrow-up-right', () => openFunds('withdraw'), !card.funds)}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-1 flex-col px-3 pb-2">
        <AccountOrders active={card.byChart ? chartKey : symbol} onGo={onGo} />
      </div>

      {settings && <TradeSettingsDialog onClose={() => setSettings(false)} />}
      {perf && <AccountPerformance onClose={() => setPerf(false)} />}
      {funds && (
        <Modal
          title={funds === 'deposit' ? 'Deposit' : 'Withdraw'}
          onClose={() => setFunds(null)}
          onCancel={() => setFunds(null)}
          onOk={applyFunds}
          okLabel={funds === 'deposit' ? 'Deposit' : 'Withdraw'}
          okDisabled={!valid}
          width="w-80"
          align="center"
          enterOk
        >
          <label className="block">
            <span className={'mb-1 block text-xs ' + muted}>Amount ({ccy})</span>
            <NumberField
              className="w-full"
              min={0}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
        </Modal>
      )}
    </div>
  )
}

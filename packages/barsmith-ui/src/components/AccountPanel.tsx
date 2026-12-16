import { useState, useSyncExternalStore } from 'react'
import { onCredentialChange } from '@barsmith/data-adapters'
import { GHOST_BTN, NumberField, TextField } from './Field'
import { isCurrent, logoutBrokerAccounts, useBrokerAccounts } from '../trading/brokerAccounts'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { AccountOrders, AccountPerformance } from './OrdersPanel'
import { AccountScope, investedOf, useAccount } from '../trading/tradingLayer'
import { useSplitsFor } from '../trading/splits'
import { amount, ccyOf } from './TradeCard'
import { Popup, PopupDivider, PopupHeader, PopupItem, PopupSection } from './Popup'
import { TradeSettingsDialog } from './TradeSettingsDialog'
import { OPEN_ORDER_EVENT } from './TradeWidget'
import type { Order } from '../trading/orders'
import { groupOf, useOrders } from '../trading/ordersStore'
import {
  BROKER_NAMES,
  brokerUsable,
  pickBroker,
  storedRealized,
  useTrading
} from '../trading/trading'
import { DEFAULTS, useTradeSettings } from '../trading/tradeSettings'
import { liveBalance } from '../trading/brokerLayer'

export const INTEGRATIONS_EVENT = 'barsmith:integrations'

// Upstox wins when both are connected (same rule as tradingLayer LiveScope)
const BROKERS = ['upstox', 'navia'] as const
const hasBroker = () => BROKERS.some((b) => brokerUsable(b))
const muted = 'text-[color:var(--c-muted)]'
const onCard = 'text-[color:var(--c-on-accent)]'
const soft = 'color-mix(in srgb, var(--c-on-accent) 70%, transparent)'
const glass = 'color-mix(in srgb, var(--c-on-accent) 18%, transparent)'

type Funds = 'deposit' | 'withdraw'

// reports write names in capitals
const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|[\s.-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase())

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
  const [funds, setFunds] = useState<Funds | null>(null)
  const [value, setValue] = useState('')
  const connected = useSyncExternalStore(onCredentialChange, hasBroker)
  const mode = useTrading((s) => s.mode)
  const setMode = useTrading((s) => s.setMode)
  const paper = useTrading((s) => s.paper)
  const paperAccounts = useTrading((s) => s.accounts)
  const activeId = useTrading((s) => s.activeId)
  const openAccount = useTrading((s) => s.openAccount)
  const removeAccount = useTrading((s) => s.removeAccount)
  const switchAccount = useTrading((s) => s.switchAccount)
  const account = paperAccounts.find((a) => a.id === activeId)
  const [newAcc, setNewAcc] = useState(false)
  const [accName, setAccName] = useState('')
  const [accCap, setAccCap] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const { summary, kind, data } = useAccount()
  const imported = kind === 'imported'
  const pickedBroker = useTrading((s) => s.broker)
  const realAccounts = useBrokerAccounts((s) => s.accounts)
  const switchBroker = useBrokerAccounts((s) => s.switchTo)
  const [newKind, setNewKind] = useState(false)
  const activeBroker = pickBroker(pickedBroker) ?? pickedBroker
  const brokerName = () => BROKER_NAMES[activeBroker]
  const capital = useTradeSettings((s) => s.capital)
  const reports = useOrders((s) => s.reports)
  const selected = useOrders((s) => s.selected)
  const broker = useOrders((s) => s.broker)

  // one account per report holder and broker
  const accounts = new Map<string, { id: string; broker: string; name: string; ucc: string }>()
  for (const [key, r] of Object.entries(reports)) {
    const id = groupOf(key, r)
    accounts.set(id + '|' + r.broker, {
      id,
      broker: r.broker,
      name: r.name ? titleCase(r.name) : r.broker,
      ucc: r.ucc ?? ''
    })
  }
  const list = [...accounts.values()]
  const shown = list.filter(
    (a) => (!selected || a.id === selected) && (!broker || a.broker === broker)
  )

  const allOrders = useOrders((s) => s.all)
  const splits = useSplitsFor([...new Set(allOrders.map((o) => o.sym))].sort())
  // invested amount of one imported account, or of all of them
  const heldBy = (a?: { id: string; broker: string }) =>
    investedOf(
      a
        ? allOrders.filter(
            (o) =>
              !!o.src &&
              groupOf(o.src, reports[o.src]) === a.id &&
              reports[o.src]?.broker === a.broker
          )
        : allOrders,
      splits
    )
  const live = kind === 'live'
  const balance = capital + paper.realized
  // the demo card moves with the open P&L at live prices like the live brokers (liveBalance); withdraw checks keep using the cash
  const equity = kind === 'paper' ? (liveBalance(balance, data.open) ?? balance) : balance
  // the card keeps cash plus open P&L (paper, live) or what is invested (reports)
  const figure = imported
    ? summary.ready
      ? summary.cost
      : undefined
    : live
      ? data.balance
      : equity
  const ccy = imported || live ? 'INR' : ccyOf(Object.keys(paper.positions)[0] ?? symbol)
  const n = Number(value)
  const valid = n > 0 && (funds !== 'withdraw' || n <= balance)

  const title = imported
    ? shown.length === 1
      ? shown[0].name
      : 'All accounts'
    : live
      ? brokerName()
      : (account?.name ?? 'Demo')
  const subtitle = imported
    ? [...new Set(shown.map((a) => a.broker))].join(', ')
    : live
      ? 'Standard'
      : 'Standard · ' + (account?.number ?? '')

  const pick = (fn: () => void) => () => {
    setMenu(false)
    fn()
  }
  const show = (next: 'paper' | 'live') => {
    useOrders.getState().setImported(false)
    setMode(next)
  }
  const showReport = (id: string, name: string) => {
    useOrders.getState().select(id, name)
    useOrders.getState().setImported(true)
  }
  const openFunds = (f: Funds) => {
    setValue('')
    setFunds(f)
  }
  const applyFunds = () => {
    if (!funds || !valid) return
    useTradeSettings.getState().set({ capital: capital + (funds === 'deposit' ? n : -n) })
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

  const base = live ? 'var(--c-up)' : 'var(--c-accent)'

  // account rows of the switch popup
  const avatar = (name: string, on: boolean) => (
    <span
      className={
        'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ' +
        (on
          ? 'bg-[color:var(--c-accent)] text-[color:var(--c-on-accent)]'
          : 'bg-[color:var(--c-raised)] text-[color:var(--c-fg)]')
      }
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
  const row = (name: string, sub: string, value?: string) => (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
      <span className="min-w-0 leading-tight">
        <span className="block truncate">{name}</span>
        <span className={'block truncate text-[10px] ' + muted}>{sub}</span>
      </span>
      {value && <span className="shrink-0 font-mono text-[11px]">{value}</span>}
    </span>
  )

  return (
    <div className="scroll-area flex min-h-0 flex-1 flex-col overflow-y-auto !py-0">
      <div className="shrink-0 px-3 pt-3">
        <div
          className="relative mx-auto w-full max-w-[22rem] overflow-hidden rounded-2xl p-4 shadow-md"
          style={{
            aspectRatio: '1.9 / 1',
            background:
              'linear-gradient(135deg, ' +
              base +
              ' 0%, color-mix(in srgb, ' +
              base +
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
                <div className={'truncate text-sm font-semibold ' + onCard}>{title}</div>
                <div className="truncate text-[11px]" style={{ color: soft }}>
                  {subtitle}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  className={'rounded-full px-2 py-0.5 text-[11px] font-semibold ' + onCard}
                  style={{ background: glass }}
                >
                  {imported ? 'Imported' : live ? 'Real' : 'Demo'}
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
                      {paperAccounts.map((a) => {
                        const on = !imported && !live && a.id === activeId
                        const total =
                          a.id === activeId
                            ? equity
                            : (a.capital ?? DEFAULTS.capital) + storedRealized(a.id)
                        return (
                          <PopupItem
                            key={a.id}
                            active={on}
                            icon={avatar(a.name, on)}
                            onClick={pick(() => {
                              show('paper')
                              switchAccount(a.id)
                            })}
                            action={
                              paperAccounts.length > 1 && (
                                <button
                                  type="button"
                                  title="Remove account"
                                  onClick={pick(() => setRemoving(a.id))}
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
                            {row(
                              a.name,
                              'Demo · ' + a.number,
                              (total < 0 ? '-' : '') + amount(Math.abs(total))
                            )}
                          </PopupItem>
                        )
                      })}
                      {realAccounts.length > 0 && (
                        <>
                          {/* demo and real accounts are one list */}
                          {realAccounts.map((a) => {
                            const on = live && activeBroker === a.broker && isCurrent(a)
                            return (
                              <PopupItem
                                key={a.id}
                                active={on}
                                icon={avatar(a.label, on)}
                                onClick={pick(() => {
                                  switchBroker(a.id)
                                  show('live')
                                })}
                              >
                                {row(
                                  a.label,
                                  'Real · ' + BROKER_NAMES[a.broker],
                                  on && data.balance !== undefined
                                    ? amount(data.balance)
                                    : undefined
                                )}
                              </PopupItem>
                            )
                          })}
                        </>
                      )}
                      {list.length > 0 && <PopupSection>Imported</PopupSection>}
                      {list.map((a) => {
                        const on = imported && selected === a.id && broker === a.broker
                        return (
                          <PopupItem
                            key={a.id + '|' + a.broker}
                            active={on}
                            icon={avatar(a.name, on)}
                            onClick={pick(() => showReport(a.id, a.broker))}
                          >
                            {row(a.name, a.broker, amount(heldBy(a)))}
                          </PopupItem>
                        )
                      })}
                      {list.length > 1 && (
                        <PopupItem
                          active={imported && !selected && !broker}
                          icon={avatar('All', imported && !selected && !broker)}
                          onClick={pick(() => showReport('', ''))}
                        >
                          {row('All imported', list.length + ' reports', amount(heldBy()))}
                        </PopupItem>
                      )}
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
                {imported ? 'Invested' : 'Balance'}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className={'truncate font-mono text-2xl font-semibold ' + onCard}>
                  {figure === undefined ? '--' : (figure < 0 ? '-' : '') + amount(Math.abs(figure))}
                </span>
                <span className="text-xs" style={{ color: soft }}>
                  {ccy}
                </span>
                {live && data.refresh && (
                  <button
                    type="button"
                    title="Refresh balance"
                    aria-label="Refresh balance"
                    onClick={() => data.refresh?.()}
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
                    show('paper')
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
                      placeholder={'Account ' + (paperAccounts.length + 1)}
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
              {removing !== null && (
                <Modal
                  title="Remove account"
                  onClose={() => setRemoving(null)}
                  onCancel={() => setRemoving(null)}
                  onOk={() => {
                    removeAccount(removing)
                    setRemoving(null)
                  }}
                  okLabel="Remove"
                  danger
                  width="w-80"
                  align="center"
                >
                  <p className="text-sm text-[color:var(--c-fg)]">
                    {paperAccounts.find((a) => a.id === removing)?.name} will be removed with its
                    positions, orders and trade history. This cannot be undone.
                  </p>
                </Modal>
              )}
            </div>

            <div className="flex justify-end gap-1.5">
              {action(
                'Trade',
                'circle-dollar-sign',
                () => window.dispatchEvent(new Event(OPEN_ORDER_EVENT)),
                imported
              )}
              {action('Deposit', 'arrow-down', () => openFunds('deposit'), live || imported)}
              {action('Withdraw', 'arrow-up-right', () => openFunds('withdraw'), live || imported)}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-1 flex-col px-3 pb-2">
        <AccountOrders active={imported ? chartKey : symbol} onGo={onGo} />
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
            <span className={'mb-1 block text-xs ' + muted}>Paper money amount ({ccy})</span>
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

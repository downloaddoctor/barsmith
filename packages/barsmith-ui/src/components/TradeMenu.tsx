import { useState, useSyncExternalStore } from 'react'
import { disconnectApi, hasCredential, onCredentialChange } from '@barsmith/data-adapters'
import { BROKER_NAMES, brokerUsable, pickBroker, useTrading } from '../trading/trading'
import { liveBalance } from '../trading/brokerLayer'
import { AccountScope, useAccount } from '../trading/tradingLayer'
import { useTradeSettings } from '../trading/tradeSettings'
import { Icon } from './Icon'
import { Popup, PopupDivider, PopupItem, PopupSection } from './Popup'
import { TradeSettingsDialog } from './TradeSettingsDialog'
import { useAccountRows } from './useAccountRows'

const BROKERS = ['upstox', 'navia'] as const
const hasBroker = () => BROKERS.some((b) => brokerUsable(b))
const brokerName = () => BROKER_NAMES[pickBroker(useTrading.getState().broker) ?? 'upstox']
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

const badge = (letter: string, tone: string, size: string) => (
  <span
    className={
      'flex shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-[color:var(--c-on-accent)] ' +
      size
    }
    style={{ background: tone }}
  >
    {letter}
  </span>
)

const Stat = ({ value, label }: { value: string | number; label: string }) => (
  <div>
    <div className="font-mono text-xs text-[color:var(--c-strong)]">{value}</div>
    <div className="text-[10px] text-[color:var(--c-muted)]">{label}</div>
  </div>
)

// the same three figures for any account: demo or real is only where the data comes from
function Stats({ cash }: { cash: number }) {
  const { kind, data } = useAccount()
  const balance = kind === 'paper' ? (liveBalance(cash, data.open) ?? cash) : data.balance
  return (
    <div className="grid grid-cols-3 gap-1 text-center">
      <Stat value={balance === undefined ? '--' : fmt(balance)} label="Balance" />
      <Stat value={data.open.length} label="Positions" />
      <Stat value={data.pending.length} label="Orders" />
    </div>
  )
}

/** TopBar 'Trade' pill: account badge + label, chevron opens the account menu (the same list of demo and real accounts as the accounts panel). */
export function TradeMenu({ onIntegrations }: { onIntegrations: () => void }) {
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(false)
  const connected = useSyncExternalStore(onCredentialChange, hasBroker)
  const mode = useTrading((s) => s.mode)
  const setMode = useTrading((s) => s.setMode)
  const paper = useTrading((s) => s.paper)
  const demoAccounts = useTrading((s) => s.accounts)
  const activeId = useTrading((s) => s.activeId)
  const capital = useTradeSettings((s) => s.capital)
  const rows = useAccountRows()
  const live = mode === 'live' && connected
  const cash = capital + paper.realized
  const demoName = demoAccounts.find((a) => a.id === activeId)?.name ?? 'Demo'
  const close = () => setOpen(false)

  const trade = (side: 'SELL' | 'BUY') => (
    <button
      type="button"
      title={side === 'BUY' ? 'Buy' : 'Sell'}
      onClick={() => window.dispatchEvent(new CustomEvent('barsmith:open-order', { detail: side }))}
      className="h-7 rounded-full border px-3 text-xs font-semibold transition-colors hover:bg-[color:var(--c-border)]"
      style={{
        borderColor: side === 'BUY' ? 'var(--c-accent)' : 'var(--c-down)',
        color: side === 'BUY' ? 'var(--c-accent)' : 'var(--c-down)'
      }}
    >
      {side === 'BUY' ? 'Buy' : 'Sell'}
    </button>
  )

  return (
    <div className="relative flex items-center gap-1.5">
      {trade('SELL')}
      {trade('BUY')}
      <div className="flex h-7 items-center overflow-hidden rounded-full border border-[color:var(--c-border2)] bg-[color:var(--c-raised)]">
        <button
          type="button"
          title={'Trade (' + (live ? brokerName() : 'Demo') + ')'}
          onClick={() => setOpen((v) => !v)}
          className="flex h-full items-center gap-1.5 pl-1.5 pr-2 text-xs font-semibold text-[color:var(--c-strong)] transition-colors hover:bg-[color:var(--c-border)]"
        >
          <span className="relative">
            {badge(
              live ? brokerName()[0] : 'D',
              live ? 'var(--c-up)' : 'var(--c-accent)',
              'h-5 w-5'
            )}
          </span>
          Trade
          <Icon
            name="chevron-down"
            rail="xs"
            className="transition-transform duration-200"
            style={{ transform: open ? 'rotate(180deg)' : undefined }}
          />
        </button>
      </div>
      {open && (
        <Popup onClose={close} className="end-0 top-full z-[90] mt-1 w-64">
          <div className="m-1 space-y-2 rounded-lg bg-[color:var(--c-raised)] p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[color:var(--c-fg2)]">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: live ? 'var(--c-up)' : 'var(--c-accent)' }}
              />
              {live ? 'Real account · ' + brokerName() : 'Demo account · ' + demoName}
            </div>
            <AccountScope kind={live ? 'live' : 'paper'}>
              <Stats cash={cash} />
            </AccountScope>
          </div>
          <PopupSection>Accounts</PopupSection>
          {rows.map((r) => (
            <PopupItem
              key={r.id}
              active={r.active}
              icon={badge(
                r.name.slice(0, 1).toUpperCase(),
                r.active ? 'var(--c-accent)' : 'var(--c-muted)',
                'h-6 w-6'
              )}
              onClick={() => {
                close()
                r.select()
              }}
            >
              <span className="min-w-0 leading-tight">
                <span className="block truncate">{r.name}</span>
                <span className="block truncate text-[10px] text-[color:var(--c-muted)]">
                  {r.sub}
                </span>
              </span>
            </PopupItem>
          ))}
          <PopupDivider />
          <PopupItem
            icon={<Icon name="hexagon" size={16} />}
            onClick={() => {
              close()
              setSettings(true)
            }}
          >
            Trading settings...
          </PopupItem>
          <PopupItem
            icon={<Icon name="folder" size={16} />}
            hint={connected ? undefined : 'Upstox, Navia'}
            onClick={() => {
              close()
              onIntegrations()
            }}
          >
            {connected ? 'Connect another broker...' : 'Connect a broker...'}
          </PopupItem>
          {connected && (
            <>
              <PopupDivider />
              <PopupItem
                icon={<Icon name="log-out" size={16} />}
                className="text-[color:var(--c-down)]"
                onClick={() => {
                  close()
                  setMode('paper')
                  for (const b of BROKERS) if (hasCredential(b)) void disconnectApi(b)
                }}
              >
                Log out
              </PopupItem>
            </>
          )}
        </Popup>
      )}
      {settings && <TradeSettingsDialog onClose={() => setSettings(false)} />}
    </div>
  )
}

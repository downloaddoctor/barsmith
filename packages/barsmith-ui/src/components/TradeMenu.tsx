import { useState, useSyncExternalStore } from 'react'
import { disconnectApi, hasCredential, onCredentialChange } from '@barsmith/data-adapters'
import {
  BROKER_NAMES,
  brokerUsable,
  pickBroker,
  useTrading as useBrokerPick
} from '../trading/trading'
import { Icon } from './Icon'
import { Popup, PopupDivider, PopupItem } from './Popup'
import { TradeSettingsDialog } from './TradeSettingsDialog'
import { useTrading } from '../trading/trading'
import { useTradeSettings } from '../trading/tradeSettings'

const BROKERS = ['upstox', 'navia'] as const
const hasBroker = () => BROKERS.some((b) => brokerUsable(b))
const brokerName = () => BROKER_NAMES[pickBroker(useBrokerPick.getState().broker) ?? 'upstox']
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** TopBar 'Trade' pill: broker badge + label, chevron opens the account menu. With a broker connected, the menu starts with a Paper / Live switch. */
export function TradeMenu({ onIntegrations }: { onIntegrations: () => void }) {
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(false)
  const connected = useSyncExternalStore(onCredentialChange, hasBroker)
  useBrokerPick((s) => s.broker)
  const mode = useTrading((s) => s.mode)
  const setMode = useTrading((s) => s.setMode)
  const paper = useTrading((s) => s.paper)
  const capital = useTradeSettings((s) => s.capital)
  const live = mode === 'live' && connected
  const positions = Object.keys(paper.positions).length
  const orders = paper.orders.length
  const balance = capital + paper.realized
  const close = () => setOpen(false)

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

  const seg = (m: 'paper' | 'live', name: string, letter: string) => {
    const on = (m === 'live') === live
    const tone = m === 'live' ? 'var(--c-down)' : 'var(--c-accent)'
    return (
      <button
        type="button"
        onClick={() => setMode(m)}
        className={
          'flex flex-1 items-center justify-center gap-1.5 rounded-full py-1 text-[11px] font-semibold transition-colors ' +
          (on
            ? 'bg-[color:var(--c-bg)] text-[color:var(--c-strong)] shadow-sm'
            : 'text-[color:var(--c-fg2)] hover:text-[color:var(--c-strong)]')
        }
      >
        {badge(letter, on ? tone : 'var(--c-muted)', 'h-4 w-4')}
        {name}
      </button>
    )
  }

  const stat = (value: string | number, label: string) => (
    <div>
      <div className="font-mono text-xs text-[color:var(--c-strong)]">{value}</div>
      <div className="text-[10px] text-[color:var(--c-muted)]">{label}</div>
    </div>
  )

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
          title={'Trade (' + (live ? brokerName() : 'Paper') + ')'}
          onClick={() => setOpen((v) => !v)}
          className="flex h-full items-center gap-1.5 pl-1.5 pr-2 text-xs font-semibold text-[color:var(--c-strong)] transition-colors hover:bg-[color:var(--c-border)]"
        >
          <span className="relative">
            {badge(live ? 'U' : 'P', live ? 'var(--c-down)' : 'var(--c-accent)', 'h-5 w-5')}
            <span
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-[color:var(--c-bg)]"
              style={{
                background: live ? 'var(--c-down)' : connected ? 'var(--c-up)' : 'var(--c-muted)'
              }}
            />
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
            {connected && (
              <div className="flex gap-0.5 rounded-full bg-[color:var(--c-border)] p-0.5">
                {seg('paper', 'Paper', 'P')}
                {seg('live', brokerName(), brokerName()[0])}
              </div>
            )}
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-[color:var(--c-fg2)]">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    background: live ? 'var(--c-down)' : 'var(--c-accent)'
                  }}
                />
                {live ? 'Live account · ' + brokerName() : 'Paper account'}
              </span>
              {!connected && (
                <button
                  type="button"
                  className="text-[color:var(--c-accent)] hover:underline"
                  onClick={() => {
                    close()
                    onIntegrations()
                  }}
                >
                  Go live
                </button>
              )}
            </div>
            {!live && (
              <div className="grid grid-cols-3 gap-1 text-center">
                {stat(fmt(balance), 'Balance')}
                {stat(positions, 'Positions')}
                {stat(orders, 'Orders')}
              </div>
            )}
          </div>
          <PopupItem
            icon={<Icon name="hexagon" size={16} />}
            onClick={() => {
              close()
              setSettings(true)
            }}
          >
            Trading settings...
          </PopupItem>
          <PopupDivider />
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

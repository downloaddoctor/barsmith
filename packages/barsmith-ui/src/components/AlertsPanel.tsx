import { useState } from 'react'
import { formatPrice } from '@barsmith/chart-engine'
import { instrumentLabel } from '@barsmith/data-adapters'
import { useStore } from '../state/store'
import { Icon } from './Icon'
import { COND_LABELS } from '../alerts/priceAlertMeta'
import { WatchAlerts } from './WatchAlerts'

type Tab = 'price' | 'indicator' | 'log'

const iconBtn =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)]'

function Empty({ children }: { children: string }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[color:var(--c-raised)] text-[color:var(--c-muted)]">
        <Icon name="bell" size={18} />
      </span>
      <p className="text-xs leading-relaxed text-[color:var(--c-muted)]">{children}</p>
    </div>
  )
}

function stamp(ms: number): { time: string; day: string } {
  const d = new Date(ms)
  const time = d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
  const today = new Date().toDateString() === d.toDateString()
  return { time, day: today ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) }
}

/** Alert log: every alert that fired (price, chart indicator, watched symbol), newest first. */
function AlertLog() {
  const log = useStore((s) => s.alertLog)
  const clear = useStore((s) => s.clearAlertLog)
  if (log.length === 0) {
    return <Empty>No alerts have fired yet. Triggered alerts are recorded here.</Empty>
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-[10px] text-[color:var(--c-muted)]">{log.length} entries</span>
        <button
          type="button"
          onClick={clear}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-down)]"
        >
          <Icon name="trash-2" size={11} />
          Clear
        </button>
      </div>
      {[...log].reverse().map((e) => {
        const t = stamp(e.time)
        return (
          <div
            key={e.id}
            className="rounded-lg border border-[color:var(--c-border)] bg-[color:var(--c-raised)]/40 px-2.5 py-2"
          >
            <div className="flex items-baseline gap-1.5">
              <span className="truncate text-xs font-semibold text-[color:var(--c-strong)]">
                {instrumentLabel(e.symbol)}
              </span>
              <span className="ms-auto shrink-0 font-mono text-[10px] text-[color:var(--c-muted)]">
                {t.day ? t.day + ' ' : ''}
                {t.time}
              </span>
            </div>
            <div className="mt-0.5 break-words text-[11px] text-[color:var(--c-fg2)]">
              {e.title}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Right-hand alerts panel: price alerts, indicator alerts enabled per symbol, and the log of fired alerts. */
export function AlertsPanel() {
  const [tab, setTab] = useState<Tab>('price')
  const priceAlerts = useStore((s) => s.priceAlerts)
  const firing = useStore((s) => s.firingAlerts)
  const logCount = useStore((s) => s.alertLog.length)
  const removePriceAlert = useStore((s) => s.removePriceAlert)
  const setAlertEditId = useStore((s) => s.setAlertEditId)
  const indicators = useStore((s) => s.scriptIndicators)
  const indCount = indicators.reduce((n, i) => n + (i.watch?.length ?? 0), 0)

  const tabCls = (t: Tab) =>
    'flex flex-1 items-center justify-center gap-1 border-b-2 px-1.5 py-2 text-[11px] font-semibold ' +
    (tab === t
      ? 'border-[color:var(--c-accent)] text-[color:var(--c-strong)]'
      : 'border-transparent text-[color:var(--c-muted)] hover:text-[color:var(--c-fg)]')
  const badge =
    'rounded-full bg-[color:var(--c-raised)] px-1.5 text-[10px] font-medium text-[color:var(--c-fg2)]'
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'price', label: 'Price', count: priceAlerts.length },
    { id: 'indicator', label: 'Indicators', count: indCount },
    { id: 'log', label: 'Log', count: logCount }
  ]

  return (
    <aside className="flex min-h-0 w-full flex-1 flex-col bg-[color:var(--c-bg)]">
      <div className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-[color:var(--c-muted)]">
        Alerts
      </div>
      <div className="flex border-b border-[color:var(--c-border)]" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tabCls(t.id)}
            onClick={() => setTab(t.id)}
          >
            {t.label} <span className={badge}>{t.count}</span>
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto scroll-area p-2">
        {tab === 'price' && (
          <>
            {priceAlerts.length === 0 && (
              <Empty>
                No price alerts. Right-click the chart or use the + next to the price label to add
                one.
              </Empty>
            )}
            <div className="flex flex-col gap-1.5">
              {priceAlerts.map((a) => (
                <div
                  key={a.id}
                  className={
                    'flex items-center gap-2 rounded-lg border bg-[color:var(--c-raised)]/40 px-2.5 py-2 hover:border-[color:var(--c-border2)] ' +
                    (firing.includes(a.id)
                      ? 'border-[color:var(--c-warn)]'
                      : 'border-[color:var(--c-border)]')
                  }
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color:var(--c-warn)]/20 text-[color:var(--c-warn)]">
                    <Icon name="bell" size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="truncate text-xs font-semibold text-[color:var(--c-strong)]">
                        {instrumentLabel(a.symbol)}
                      </span>
                      <span className="ms-auto shrink-0 font-mono text-xs text-[color:var(--c-fg)]">
                        {formatPrice(a.price)}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-[color:var(--c-muted)]">
                      {COND_LABELS[a.cond ?? 'cross']} ·{' '}
                      {a.trigger === 'every' ? 'Every time' : 'Once'}
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Edit alert"
                    aria-label="Edit alert"
                    onClick={() => setAlertEditId(a.id)}
                    className={iconBtn}
                  >
                    <Icon name="settings" size={13} />
                  </button>
                  <button
                    type="button"
                    title="Remove alert"
                    aria-label="Remove alert"
                    onClick={() => removePriceAlert(a.id)}
                    className={iconBtn + ' hover:!text-[color:var(--c-down)]'}
                  >
                    <Icon name="trash-2" size={13} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        {tab === 'indicator' && <WatchAlerts />}
        {tab === 'log' && <AlertLog />}
      </div>
    </aside>
  )
}

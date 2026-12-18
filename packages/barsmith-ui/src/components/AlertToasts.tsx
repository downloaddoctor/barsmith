import { useCallback, useEffect, useRef, useState } from 'react'
import type { Bar } from '@barsmith/chart-engine'
import { formatPrice } from '@barsmith/chart-engine'
import { useStore } from '../state/store'
import { Icon } from './Icon'
import { instrumentLabel } from '@barsmith/data-adapters'
import { pageUnseen, showNotification } from '../alerts/notify'
import { PRICE_EVENT, PRICE_FLASH_MS, firePriceToast } from '../alerts/toastEvents'
import type { OrderKind, PriceToast } from '../alerts/toastEvents'

// the toast API lives in alerts/toastEvents.ts; re-exported for the components that already import it from here
export { PRICE_FLASH_MS, firePriceToast }
export type { OrderKind }
import '../toasts.css'

interface AlertSource {
  alerts: { bar: number; title: string }[]
  offset: number
}

interface Toast {
  id: number
  title: string
  at: string
  symbol?: string
  // set for order toasts: picks the icon and hides Edit
  kind?: OrderKind
  leaving?: boolean
}

const ORDER_ICON: Record<OrderKind, [string, string]> = {
  placed: ['var(--c-accent)', 'm6 15 6-6 6 6'],
  modified: ['var(--c-up)', 'm5 12 5 5 9-10'],
  executed: ['var(--c-up)', 'm5 12 5 5 9-10'],
  cancelled: ['var(--c-muted)', 'M6 6l12 12M18 6 6 18']
}

interface AlertToastsProps {
  bars: Bar[]
  sources: AlertSource[]
  symbol: string
  // live or replay running: history alerts never toast, only ones firing on the newest bar
  active: boolean
  // changes with symbol or timeframe: alerts already present then are recorded, never toasted
  resetKey: string
  onEdit: () => void
}

const TOAST_MS = 20000
const MAX_TOASTS = 20

function clock(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

const TEST_EVENT = 'barsmith:test-toast'

/** Short two-tone beep at the Settings → Alerts volume (no-op when muted or audio blocked). */
function beep(): void {
  const s = useStore.getState().canvasSettings
  if (!s.alertVolumeOn || s.alertVolume <= 0) return
  try {
    const ctx = new AudioContext()
    const gain = ctx.createGain()
    gain.gain.value = Math.min(1, s.alertVolume / 100) * 0.2
    gain.connect(ctx.destination)
    ;[880, 1175].forEach((f, i) => {
      const osc = ctx.createOscillator()
      osc.frequency.value = f
      osc.connect(gain)
      osc.start(ctx.currentTime + i * 0.12)
      osc.stop(ctx.currentTime + i * 0.12 + 0.1)
    })
    window.setTimeout(() => void ctx.close(), 500)
  } catch {
    // audio unavailable — toast still shows
  }
}

/** Fires n fake alerts (Settings → Alerts) a few hundred ms apart, like a live burst. */
export function fireTestToasts(n: number): void {
  for (let i = 0; i < n; i++) {
    window.setTimeout(() => {
      const price = (42800 + Math.random() * 300).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
      window.dispatchEvent(new CustomEvent<string>(TEST_EVENT, { detail: price }))
    }, i * 400)
  }
}

const svgProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const
}

function ToastCard({
  toast,
  symbol,
  onEdit,
  onClose
}: {
  toast: Toast
  symbol: string
  onEdit: () => void
  onClose: () => void
}) {
  return (
    <div className="pointer-events-auto flex items-stretch overflow-hidden rounded-md bg-[color:var(--c-bg)] shadow-lg ring-1 ring-[color:var(--c-border)]">
      <span className="w-0.5 shrink-0 bg-[color:var(--c-accent)]" />
      <div className="min-w-0 flex-1 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[color:var(--c-fg)]">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: toast.kind ? ORDER_ICON[toast.kind][0] : 'var(--c-accent)' }}
            strokeWidth="2"
            {...svgProps}
          >
            {toast.kind ? (
              <path d={ORDER_ICON[toast.kind][1]} />
            ) : (
              <>
                <path d="M10.268 21a2 2 0 0 0 3.464 0" />
                <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
              </>
            )}
          </svg>
          <span className="truncate">{instrumentLabel(toast.symbol ?? symbol)}</span>
          <span className="ms-auto shrink-0 font-mono text-[10px] font-normal text-[color:var(--c-muted)]">
            {toast.at}
          </span>
          <button
            type="button"
            title="Close"
            aria-label="Close"
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-md text-[color:var(--c-fg2)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)]"
            onClick={onClose}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[12px]">
          <span className="min-w-0 flex-1 truncate text-[color:var(--c-fg2)]" title={toast.title}>
            {toast.title}
          </span>
          {!toast.kind && (
            <button
              type="button"
              className="shrink-0 text-[11px] text-[color:var(--c-accent)] hover:underline"
              onClick={onEdit}
            >
              Edit
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Toast popups for script alerts that fire on the newest bar while live or replay is running.
 *  One alert shows alone; several collapse to the newest with a "Show more N" pill (expand to the
 *  full list, "Show less N" to collapse) and a round X that dismisses all. */
export function AlertToasts({ bars, sources, symbol, active, resetKey, onEdit }: AlertToastsProps) {
  const symRef = useRef(symbol)
  symRef.current = symbol
  const keyRef = useRef(resetKey)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [expanded, setExpanded] = useState(false)
  const seen = useRef(new Set<string>())
  const seeded = useRef(false)
  const mark = useRef(0)
  const nextId = useRef(1)
  const timers = useRef<number[]>([])

  // Mark toasts as leaving so the exit animation plays, then drop them after it ends.
  const dismiss = useCallback((ids: number[] | null) => {
    setToasts((prev) =>
      prev.map((x) => (ids === null || ids.includes(x.id) ? { ...x, leaving: true } : x))
    )
    timers.current.push(
      window.setTimeout(() => setToasts((prev) => prev.filter((x) => !x.leaving)), 220)
    )
  }, [])

  const push = useCallback(
    (titles: string[], sym?: string, kind?: OrderKind) => {
      beep()
      useStore
        .getState()
        .addAlertLog(titles.map((title) => ({ title, symbol: sym ?? symRef.current })))
      // away from the page: also raise a system notification
      if (pageUnseen()) {
        for (const t of titles) void showNotification(instrumentLabel(sym ?? symRef.current), t)
      }
      const at = clock()
      const added = titles.map((title) => ({
        id: nextId.current++,
        title,
        kind,
        at,
        symbol: sym ?? symRef.current
      }))
      setToasts((prev) => [...prev, ...added].slice(-MAX_TOASTS))
      if (!useStore.getState().canvasSettings.toastAutoHide) return
      for (const t of added) {
        timers.current.push(window.setTimeout(() => dismiss([t.id]), TOAST_MS))
      }
    },
    [dismiss]
  )

  useEffect(() => {
    // Test toast: add a real price alert next to the live price and trigger it, so the
    // line + label flash exactly like a real crossing, then it is removed.
    const on = () => {
      const last = bars[bars.length - 1]
      if (!last) return
      const price = last.close * (1 + (Math.random() - 0.5) * 0.002)
      useStore.getState().addPriceAlert(price)
      const list = useStore.getState().priceAlerts
      const added = list[list.length - 1]
      if (!added) return
      useStore.getState().triggerPriceAlert(added.id)
      push([`${symbol} Crossing ${formatPrice(price)}`])
      timers.current.push(
        window.setTimeout(() => useStore.getState().removePriceAlert(added.id), PRICE_FLASH_MS)
      )
    }
    window.addEventListener(TEST_EVENT, on)
    return () => window.removeEventListener(TEST_EVENT, on)
  }, [push, symbol, bars])

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<PriceToast>).detail
      push([d.title], d.symbol, d.kind)
    }
    window.addEventListener(PRICE_EVENT, on)
    return () => window.removeEventListener(PRICE_EVENT, on)
  }, [push])

  useEffect(() => {
    const ts = timers.current
    return () => ts.forEach((t) => window.clearTimeout(t))
  }, [])

  useEffect(() => {
    if (toasts.length < 2 && expanded) setExpanded(false)
  }, [toasts.length, expanded])

  useEffect(() => {
    if (keyRef.current !== resetKey) {
      keyRef.current = resetKey
      seen.current.clear()
      seeded.current = false
    }
    if (!active || bars.length === 0) {
      seen.current.clear()
      seeded.current = false
      return
    }
    const lastIdx = bars.length - 1
    const lastTime = bars[lastIdx].time
    const fresh: string[] = []
    // Indicator results can land after newer bars opened, so toast every alert on a bar newer
    // than the watermark instead of requiring it to sit on the very last bar.
    if (!seeded.current) mark.current = lastTime
    let newest = mark.current
    for (const src of sources) {
      // alerts are ordered by bar: walk back from the end and stop at the watermark
      for (let i = src.alerts.length - 1; i >= 0; i--) {
        const a = src.alerts[i]
        const bar = bars[src.offset + a.bar]
        if (!bar) continue
        if (bar.time <= mark.current) break
        const key = a.title + '@' + bar.time
        if (seen.current.has(key)) continue
        seen.current.add(key)
        fresh.push(a.title)
        if (bar.time > newest) newest = bar.time
      }
    }
    mark.current = newest
    // First pass after turning live/replay on only records what already fired.
    if (!seeded.current) {
      seeded.current = true
      return
    }
    if (fresh.length === 0) return
    push(fresh)
  }, [bars, sources, active, resetKey, push])

  if (toasts.length === 0) return null
  const many = toasts.length > 1
  const shown = many && !expanded ? toasts.slice(-1) : toasts
  const close = (id: number) => dismiss([id])
  return (
    <div className="pointer-events-none absolute bottom-8 start-3 z-[var(--z-sheet)] flex max-h-[85%] w-64 flex-col gap-2">
      {many && (
        <div className="pointer-events-auto relative z-[var(--z-chart-base)] -mb-[14px] flex shrink-0 items-center justify-end gap-2 pe-2">
          <button
            type="button"
            className="flex h-7 items-center gap-1.5 rounded-full bg-[color:var(--c-bg)] px-3 text-[13px] font-medium text-[color:var(--c-fg)] shadow-lg ring-1 ring-[color:var(--c-border)] hover:bg-[color:var(--c-border)]"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Show less' : 'Show more'}
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[color:var(--c-fg)] px-1 text-[11px] font-bold text-[color:var(--c-bg)]">
              {toasts.length}
            </span>
          </button>
          <button
            type="button"
            title="Close all"
            aria-label="Close all"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--c-bg)] text-[color:var(--c-fg2)] shadow-lg ring-1 ring-[color:var(--c-border)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)]"
            onClick={() => dismiss(null)}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
      )}
      <div
        className={
          'flex min-h-0 flex-col gap-2 ' +
          (expanded
            ? 'pointer-events-auto overflow-y-auto'
            : 'relative ' + (toasts.length > 2 ? 'pb-3' : 'pb-1.5'))
        }
      >
        {many && !expanded && toasts.length > 2 && (
          <div className="pointer-events-none absolute inset-x-5 bottom-0 h-8 rounded-lg bg-[color:var(--c-bg)] ring-1 ring-[color:var(--c-border)]" />
        )}
        {many && !expanded && (
          <div
            className={
              'pointer-events-none absolute inset-x-2.5 h-8 rounded-lg bg-[color:var(--c-bg)] ring-1 ring-[color:var(--c-border)] ' +
              (toasts.length > 2 ? 'bottom-1.5' : 'bottom-0')
            }
          />
        )}
        {shown.map((t) => (
          <div key={t.id} className={(t.leaving ? 'toast-out' : 'toast-in') + ' relative shrink-0'}>
            <ToastCard
              toast={t}
              symbol={symbol}
              onEdit={() => {
                onEdit()
                close(t.id)
              }}
              onClose={() => close(t.id)}
            />
          </div>
        ))}
      </div>
    </div>
  )
}

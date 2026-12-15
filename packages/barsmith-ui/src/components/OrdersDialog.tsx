import { useState } from 'react'
import type { ReactNode } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { GHOST_BTN } from './Field'
import { parseOrdersFile } from '../trading/orders'
import type { OrdersParse } from '../trading/orders'
import { useOrders } from '../trading/ordersStore'

const muted = 'text-[color:var(--c-muted)]'
const fg = 'text-[color:var(--c-fg)]'
const line = 'border-[color:var(--c-border)]'
const bold = 'font-semibold ' + fg

type Broker = 'Groww' | 'Upstox'

// how to download the report, one short action per step
const STEPS: Record<Broker, ReactNode[]> = {
  Groww: [
    <>
      Open Groww and go to <b className={bold}>Settings → Reports → Transactions</b>.
    </>,
    <>
      Click <b className={bold}>Stocks - Order history</b>.
    </>,
    <>
      Pick dates from your <b className={bold}>first trade to today</b>.
    </>,
    <>
      Download the <b className={bold}>XLSX</b> file.
    </>
  ],
  Upstox: [
    <>
      Open{' '}
      <a
        href="https://account.upstox.com/reports/trade"
        target="_blank"
        rel="noreferrer"
        className="font-semibold text-[color:var(--c-accent)] underline"
      >
        Upstox trade reports
      </a>
      .
    </>,
    <>
      Pick dates from your <b className={bold}>first trade to today</b>.
    </>,
    <>
      Click <b className={bold}>Get report</b>.
    </>,
    <>
      Click the download button above the report and choose <b className={bold}>XLSX</b>.
    </>
  ]
}

function Heading({ n, children }: { n: number; children: ReactNode }) {
  return (
    <h3 className={'mb-2 flex items-center gap-2 text-sm ' + bold}>
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--c-strong)] text-[11px] text-[color:var(--c-bg)]">
        {n}
      </span>
      {children}
    </h3>
  )
}

export function OrdersDialog({ onClose }: { onClose: () => void }) {
  const [broker, setBroker] = useState<Broker>('Groww')
  const [parsed, setParsed] = useState<OrdersParse[]>([])
  const [errs, setErrs] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const stored = useOrders((s) => s.all.length)
  const addOrders = useOrders((s) => s.addOrders)
  const clearOrders = useOrders((s) => s.clearOrders)
  const select = useOrders((s) => s.select)

  const pick = async (files: File[]) => {
    if (files.length === 0 || busy) return
    setBusy(true)
    setErrs([])
    setParsed([])
    const done: OrdersParse[] = []
    const failed: string[] = []
    // one at a time, so one bad file does not drop the others
    for (const f of files) {
      try {
        done.push(await parseOrdersFile(f))
      } catch (e) {
        failed.push(f.name + ': ' + (e instanceof Error ? e.message : 'Failed to read file'))
      }
    }
    setParsed(done)
    setErrs(failed)
    setBusy(false)
  }

  const orders = parsed.flatMap((p) => p.orders)
  const skipped = parsed.reduce((a, p) => a + p.skipped, 0)
  const warnings = [...new Set(parsed.flatMap((p) => p.warnings))]
  const syms = [...new Set(orders.map((o) => o.sym))]
  const ok = orders.length > 0

  return (
    <Modal
      title="Import broker orders"
      onClose={onClose}
      width="w-[460px]"
      align="center"
      onCancel={onClose}
      onOk={() => {
        const found = parsed.filter((p) => p.orders.length > 0)
        for (const p of found) addOrders(p.orders, p.account)
        // several reports at once: show all of them
        if (found.length > 1) select('')
        onClose()
      }}
      okLabel={ok ? 'Import ' + orders.length.toLocaleString() + ' orders' : 'Import'}
      okDisabled={!ok}
      footerLeft={
        stored > 0 && (
          <button
            type="button"
            title={stored.toLocaleString() + ' orders stored on this device'}
            className={GHOST_BTN}
            onClick={clearOrders}
          >
            Clear stored
          </button>
        )
      }
    >
      {/* a file dropped anywhere in the dialog is read, instead of the browser opening it */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOver(false)
          void pick([...e.dataTransfer.files])
        }}
      >
        <Heading n={1}>Download your report</Heading>
        <div className="flex gap-2">
          {(Object.keys(STEPS) as Broker[]).map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={broker === b}
              onClick={() => setBroker(b)}
              className={
                'flex-1 rounded-lg border py-1.5 text-sm font-semibold ' +
                (broker === b
                  ? 'border-[color:var(--c-accent)] bg-[color:var(--c-raised)] ' + fg
                  : line + ' hover:bg-[color:var(--c-hover2)] ' + muted)
              }
            >
              {b}
            </button>
          ))}
        </div>
        <ol className="mt-3 space-y-2">
          {STEPS[broker].map((step, i) => (
            <li key={broker + i} className={'flex gap-2 text-xs leading-5 ' + muted}>
              <span
                className={
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] ' +
                  line
                }
              >
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        <div className="mt-5">
          <Heading n={2}>Add the file here</Heading>
          <label
            className={
              'group relative flex cursor-pointer flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-center transition-colors focus-within:border-[color:var(--c-accent)] hover:border-[color:var(--c-accent)] hover:bg-[color:var(--c-hover2)] ' +
              (over
                ? 'border-[color:var(--c-accent)] bg-[color:var(--c-raised)]'
                : line + ' bg-[color:var(--c-raised)]/40')
            }
          >
            <span
              className={
                'flex aspect-square h-11 min-h-11 w-11 min-w-11 shrink-0 items-center justify-center rounded-full border bg-[color:var(--c-bg)] transition-transform group-hover:-translate-y-0.5 ' +
                line +
                ' ' +
                (over ? 'scale-110 text-[color:var(--c-accent)]' : fg)
              }
            >
              <Icon name="upload" size={20} />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className={'text-sm ' + bold}>
                {busy ? 'Reading...' : over ? 'Release to add' : 'Drop files here'}
              </span>
              <span className={'text-xs ' + muted}>
                or{' '}
                <span className="font-semibold text-[color:var(--c-accent)] underline">browse</span>{' '}
                from your device
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              {['XLSX', 'CSV'].map((t) => (
                <span
                  key={t}
                  className={
                    'rounded-sm border px-1.5 py-0.5 font-mono text-[10px] ' + line + ' ' + muted
                  }
                >
                  {t}
                </span>
              ))}
              <span className={'text-[11px] ' + muted}>both brokers at once</span>
            </span>
            <input
              type="file"
              multiple
              accept=".xlsx,.csv,.tsv,.txt"
              style={{
                position: 'absolute',
                width: 1,
                height: 1,
                margin: -1,
                padding: 0,
                border: 0,
                overflow: 'hidden',
                clip: 'rect(0 0 0 0)',
                opacity: 0
              }}
              onChange={(e) => {
                void pick([...(e.target.files ?? [])])
                // the same file can be chosen again
                e.target.value = ''
              }}
            />
          </label>
        </div>

        {errs.map((m) => (
          <p key={m} className="mt-3 text-xs text-[color:var(--c-down)]">
            {m}
          </p>
        ))}
        {parsed.length > 0 && !busy && (
          <div className={'mt-3 space-y-1 rounded-lg border p-3 text-xs ' + line + ' ' + fg}>
            <div className="font-semibold">
              {ok
                ? 'Ready: ' +
                  orders.length.toLocaleString() +
                  ' orders in ' +
                  syms.length +
                  ' symbols'
                : 'No executed orders found.'}
            </div>
            {ok && (
              <div className={muted}>
                {syms.slice(0, 12).join(', ')}
                {syms.length > 12 && ' ...'}
              </div>
            )}
            {skipped > 0 && <div className={muted}>{skipped} rows skipped</div>}
            {warnings.map((w) => (
              <div key={w} className={muted}>
                {w}
              </div>
            ))}
          </div>
        )}
        <p className={'mt-3 text-[11px] ' + muted}>
          Only Groww and Upstox reports are supported for now. Times are read as IST.
        </p>
      </div>
    </Modal>
  )
}

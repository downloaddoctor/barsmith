import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { parseByName, detectGaps } from '@barsmith/data-adapters'
import type { Bar, ParseResult, ImportMode } from '@barsmith/data-adapters'
import { Dropdown } from './Dropdown'
import { Icon } from './Icon'
import { Modal } from './Modal'

interface ImportDialogProps {
  onImport: (bars: Bar[], name: string, mode: ImportMode) => void
  canMerge: boolean
  onClose: () => void
}

const muted = 'text-[color:var(--c-muted)]'
const fg = 'text-[color:var(--c-fg)]'
const line = 'border-[color:var(--c-border)]'
const bold = 'font-semibold ' + fg

function medianStep(bars: Bar[]): number {
  if (bars.length < 2) return 0
  const d: number[] = []
  const stride = Math.max(1, Math.floor(bars.length / 500))
  for (let i = stride; i < bars.length; i += stride) d.push(bars[i].time - bars[i - stride].time)
  d.sort((a, b) => a - b)
  return d[d.length >> 1] / stride
}

const fmt = (t: number) => new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 16)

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

export function ImportDialog({ onImport, canMerge, onClose }: ImportDialogProps) {
  const [mode, setMode] = useState<ImportMode>('replace')
  const [name, setName] = useState('')
  const [res, setRes] = useState<ParseResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)

  const pick = async (file: File | undefined) => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setName(file.name)
    try {
      setRes(parseByName(file.name, await file.text()))
    } catch (e) {
      setRes(null)
      setError(file.name + ': ' + (e instanceof Error ? e.message : 'Failed to read file'))
    } finally {
      setBusy(false)
    }
  }

  const step = useMemo(() => (res ? medianStep(res.bars) : 0), [res])
  const gap = useMemo(() => (res ? detectGaps(res.bars) : null), [res])
  const ok = !!res && res.bars.length >= 2
  const symbol =
    name
      .replace(/\.[^.]+$/, '')
      .toUpperCase()
      .slice(0, 16) || 'DATA'

  return (
    <Modal
      title="Import data"
      onClose={onClose}
      width="w-[460px]"
      align="center"
      onCancel={onClose}
      onOk={() => {
        if (res) onImport(res.bars, symbol, canMerge ? mode : 'replace')
      }}
      okLabel={ok ? 'Import ' + res.bars.length.toLocaleString() + ' bars' : 'Import'}
      okDisabled={!ok}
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
          void pick(e.dataTransfer.files[0])
        }}
      >
        <Heading n={1}>Add the file</Heading>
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
              {busy ? 'Reading...' : over ? 'Release to add' : res ? name : 'Drop a file here'}
            </span>
            <span className={'text-xs ' + muted}>
              {res ? 'or ' : 'or '}
              <span className="font-semibold text-[color:var(--c-accent)] underline">
                {res ? 'choose another file' : 'browse'}
              </span>{' '}
              {res ? '' : 'from your device'}
            </span>
          </span>
          <span className="flex items-center gap-1.5">
            {['CSV', 'JSON'].map((t) => (
              <span
                key={t}
                className={
                  'rounded-sm border px-1.5 py-0.5 font-mono text-[10px] ' + line + ' ' + muted
                }
              >
                {t}
              </span>
            ))}
          </span>
          <input
            type="file"
            accept=".csv,.tsv,.txt,.json"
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
              const input = e.currentTarget
              const file = input.files?.[0]
              // the same file can be chosen again
              input.value = ''
              void pick(file)
            }}
          />
        </label>
        <p className={'mt-2 text-[11px] ' + muted}>
          Columns: time, open, high, low, close and optional volume. Time can be epoch seconds,
          milliseconds or a date string. Intervals aggregate from 1m, so 1m data works best.
        </p>
        {error && <p className="mt-3 text-xs text-[color:var(--c-down)]">{error}</p>}

        {res && !busy && (
          <>
            <div className="mt-5">
              <Heading n={2}>Check what was found</Heading>
              <div className={'space-y-1 rounded-lg border p-3 text-xs ' + line + ' ' + fg}>
                <div className="font-semibold">
                  {ok
                    ? 'Ready: ' + res.bars.length.toLocaleString() + ' bars as ' + symbol
                    : 'Need at least 2 valid bars.'}
                </div>
                {res.bars.length > 0 && (
                  <div className={muted}>
                    {fmt(res.bars[0].time) + ' to ' + fmt(res.bars[res.bars.length - 1].time)}
                  </div>
                )}
                {step > 0 && <div className={muted}>Median spacing: {Math.round(step)}s</div>}
                {step > 0 && Math.round(step) !== 60 && (
                  <div className="text-[color:var(--c-warn)]">
                    Spacing is not 60s. Lower intervals than the data spacing will look sparse.
                  </div>
                )}
                {gap && gap.gaps > 0 && gap.largest && (
                  <div className="text-[color:var(--c-warn)]">
                    {gap.gaps.toLocaleString()} gaps, about {gap.missingBars.toLocaleString()}{' '}
                    missing bars. Largest: {fmt(gap.largest.from)} to {fmt(gap.largest.to)}.
                  </div>
                )}
                {res.warnings.map((w) => (
                  <div key={w} className="text-[color:var(--c-warn)]">
                    {w}
                  </div>
                ))}
              </div>
            </div>
            {canMerge && (
              <div className="mt-5">
                <Heading n={3}>Choose how to add it</Heading>
                <Dropdown
                  value={mode as string}
                  onChange={(v) => setMode(v as ImportMode)}
                  className="w-full py-1.5"
                  options={[
                    { value: 'replace', label: 'Replace current data' },
                    { value: 'append', label: 'Append bars newer than current data' },
                    { value: 'merge', label: 'Merge by timestamp (imported wins)' }
                  ]}
                />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

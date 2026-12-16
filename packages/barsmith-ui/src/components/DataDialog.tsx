import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import {
  disconnectApi,
  hasCredential,
  instrumentLabel,
  listApis,
  market,
  onCredentialChange,
  parseInstrument,
  toCsv,
  toJson
} from '@barsmith/data-adapters'
import type { ProviderApi } from '@barsmith/data-adapters'
import { Icon } from './Icon'
import { ProviderIcon } from './ProviderIcon'
import { GHOST_BTN, TextField } from './Field'
import { ProxyModal } from './ProxySetup'
import { ProxyIcon, useProxyState } from './ProxyStatus'
import { datasetSizes, listDatasets, loadDataset } from '../data/datasetStore'
import type { DatasetInfo } from '../data/datasetStore'

// ONE dialog for integrations: a card per provider API (status, connect or disconnect, what it offers) with its cached
// datasets folded underneath, the local proxy status on top, imported files at the bottom. Nothing here is provider
// specific: a new provider only declares registerApi (+ connect steps) and shows up as a card.

const fmtDate = (sec: number) =>
  new Date(sec * 1000).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })

// Downloads one stored dataset without opening it on the chart.
async function download(name: string, label: string, kind: 'csv' | 'json') {
  const data = await loadDataset(name)
  if (!data) return
  const text = kind === 'csv' ? toCsv(data.bars) : toJson(data.bars)
  const url = URL.createObjectURL(
    new Blob([text], { type: kind === 'csv' ? 'text/csv' : 'application/json' })
  )
  const a = document.createElement('a')
  a.href = url
  a.download = label + '.' + kind
  a.click()
  URL.revokeObjectURL(url)
}

// '12,345 bars · 01 Jan 2026 → 08 Dec 2026' from the stored index header (no bars are loaded)
function summary(info: DatasetInfo | undefined): string {
  if (!info) return ''
  const count = info.count.toLocaleString('en-US') + ' bars'
  return info.first && info.last
    ? count + ' · ' + fmtDate(info.first) + ' → ' + fmtDate(info.last)
    : count
}

// phone rows show the count and the date range on two lines
function summaryParts(info: DatasetInfo | undefined): { count: string; range: string } {
  if (!info) return { count: '', range: '' }
  return {
    count: info.count.toLocaleString('en-US') + ' bars',
    range: info.first && info.last ? fmtDate(info.first) + ' → ' + fmtDate(info.last) : ''
  }
}

const fmtBytes = (b: number): string =>
  b < 1024
    ? b + ' B'
    : b < 1048576
      ? (b / 1024).toFixed(0) + ' KB'
      : b < 1073741824
        ? (b / 1048576).toFixed(1) + ' MB'
        : (b / 1073741824).toFixed(2) + ' GB'

function useConnected(id: string): boolean {
  return useSyncExternalStore(onCredentialChange, () => hasCredential(id))
}

function Flow({ api, onDone }: { api: ProviderApi; onDone: () => void }) {
  const steps = api.connect?.steps ?? []
  const [i, setI] = useState(0)
  const [values, setValues] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const step = steps[i]
  if (!step) return null
  const ready = step.fields.every((f) => f.optional || (values[f.name] ?? '').trim() !== '')
  const submit = async () => {
    if (!ready || busy) return
    setBusy(true)
    setErr('')
    try {
      const out = await step.run(values)
      if (i + 1 >= steps.length || step.skipRest?.(values)) onDone()
      else {
        setMsg(out ?? '')
        setI(i + 1)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="mx-4 mb-3 flex flex-col gap-2 rounded-lg border border-[color:var(--c-border)] p-3"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div className="text-xs font-semibold text-[color:var(--c-strong)]">
        {step.title}{' '}
        <span className="font-normal text-[color:var(--c-muted)]">
          ({i + 1}/{steps.length})
        </span>
      </div>
      {step.hint && <p className="text-[11px] text-[color:var(--c-muted)]">{step.hint}</p>}
      {msg && <p className="text-[11px] text-[color:var(--c-fg2)]">{msg}</p>}
      {step.fields.map((f) => (
        <label key={f.name} className="flex flex-col gap-1 text-[11px] text-[color:var(--c-fg2)]">
          {f.label}
          <TextField
            secret={f.type === 'password'}
            inputMode={f.type === 'otp' ? 'numeric' : undefined}
            autoComplete={f.type === 'password' ? 'current-password' : 'off'}
            placeholder={f.placeholder}
            value={values[f.name] ?? ''}
            onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
          />
        </label>
      ))}
      {err && <p className="text-[11px] text-[color:var(--c-down)]">{err}</p>}
      <button type="submit" disabled={!ready || busy} className={GHOST_BTN + ' self-start'}>
        {busy ? 'Working...' : step.submit}
      </button>
    </form>
  )
}

interface Item {
  name: string
  label: string
}

interface Group {
  id: string
  name: string
  api?: ProviderApi
  items: Item[]
}

// Cards: every registered provider API (even with no data yet, so it can be connected), providers that only have
// data, then imported files.
function buildGroups(datasets: string[]): Group[] {
  const groups: Group[] = listApis().map((a) => ({
    id: a.id,
    name: a.name ?? a.id,
    api: a,
    items: []
  }))
  const imported: Group = { id: '', name: 'Imported files', items: [] }
  for (const name of datasets) {
    const x = parseInstrument(name)
    if (!x) {
      imported.items.push({ name, label: name })
      continue
    }
    let g = groups.find((v) => v.id === x.provider.id)
    if (!g) {
      g = { id: x.provider.id, name: x.provider.name, items: [] }
      groups.push(g)
    }
    g.items.push({ name, label: instrumentLabel(name) })
  }
  groups.push(imported)
  return groups
}

function Badge({ api }: { api: ProviderApi }) {
  const connected = useConnected(api.id)
  const text = !api.connect ? 'No login needed' : connected ? 'Connected' : 'Not connected'
  const tone = !api.connect
    ? 'text-[color:var(--c-muted)] bg-[color:var(--c-border)]'
    : connected
      ? 'text-[color:var(--c-accent)] bg-[color:var(--c-hover2)]'
      : 'text-[color:var(--c-muted)] bg-[color:var(--c-border)]'
  return (
    <span className={'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ' + tone}>
      {text}
    </span>
  )
}

// phones: the button wraps onto its own row, indented under the title (12px pad + 36px icon + 12px gap)
const CONNECT_PHONE = ' md:me-4 max-md:mb-3 max-md:ms-[3.75rem]'

function ConnectButton({
  api,
  open,
  onToggle
}: {
  api: ProviderApi
  open: boolean
  onToggle: () => void
}) {
  const connected = useConnected(api.id)
  if (!api.connect) return null
  return connected ? (
    <button
      type="button"
      className={
        GHOST_BTN +
        ' !h-7' +
        CONNECT_PHONE +
        ' max-md:!h-8 max-md:!px-3 max-md:text-xs max-md:text-[color:var(--c-muted)] max-md:hover:text-[color:var(--c-down)]'
      }
      onClick={() => void disconnectApi(api.id)}
    >
      Disconnect
    </button>
  ) : (
    <button
      type="button"
      className={
        'flex h-7 items-center rounded-md bg-[color:var(--c-strong)] px-3 text-xs font-semibold text-[color:var(--c-bg)] hover:bg-[color:var(--c-fg)] max-md:!h-9 max-md:px-4' +
        CONNECT_PHONE
      }
      onClick={onToggle}
    >
      {open ? 'Cancel' : 'Connect'}
    </button>
  )
}

// what the integration offers, from what it declares
function offers(api: ProviderApi): string {
  const parts: string[] = []
  if (market.providers().some((p) => p.id === api.id)) parts.push('Chart data')
  const n = Object.keys(api.endpoints ?? {}).length
  if (n > 0) parts.push(n + ' API calls')
  if (!parts.length) parts.push('Open data')
  return parts.join(' · ')
}

function ProxyBanner({ onOpen }: { onOpen: () => void }) {
  const state = useProxyState()
  const up = state.up === true
  return (
    <div className="mx-5 mb-3 max-md:mx-3 flex items-center gap-3 rounded-lg border border-[color:var(--c-border)] px-3 py-2">
      <ProxyIcon state={state} size={20} />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-[color:var(--c-strong)]">
          {up ? 'Local proxy connected' : 'Local proxy not connected'}
        </div>
        <div className="text-[11px] text-[color:var(--c-muted)]">
          {up
            ? 'Every provider call goes through it.'
            : 'Providers need it: download the launcher and run it.'}
        </div>
      </div>
      <button
        type="button"
        className={GHOST_BTN + ' flex items-center gap-1.5 !h-7'}
        onClick={onOpen}
      >
        <Icon name={up ? 'settings' : 'download'} size={13} />
        {up ? 'Details' : 'Set up'}
      </button>
    </div>
  )
}

interface DataDialogProps {
  datasets: string[]
  active: string | null
  onSelect: (name: string) => void
  onDelete: (name: string) => void
  onImport: () => void
  onClose: () => void
}

/** Centred modal: integrations (provider cards with connection and their stored datasets), proxy status, import. */
export function DataDialog({
  datasets,
  active,
  onSelect,
  onDelete,
  onImport,
  onClose
}: DataDialogProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [connecting, setConnecting] = useState<string | null>(null)
  const [proxyOpen, setProxyOpen] = useState(false)
  const [infos, setInfos] = useState<DatasetInfo[]>([])
  const [sizes, setSizes] = useState<Record<string, number>>({})
  useEffect(() => {
    void listDatasets().then(setInfos)
    void datasetSizes().then(setSizes)
  }, [datasets])
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const q = query.trim().toLowerCase()
  const groups = buildGroups(datasets)
    .map((g) => ({
      ...g,
      items: g.items.filter((d) => (d.label + ' ' + g.name).toLowerCase().includes(q))
    }))
    .filter((g) => (q ? g.items.length > 0 : g.api || g.items.length > 0))

  const pick = (name: string) => {
    onSelect(name)
    onClose()
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'Enter') {
      const first = groups.flatMap((g) => g.items)[0]
      if (first) pick(first.name)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-[color:var(--c-scrim)]/70 pt-[8vh] backdrop-blur-[2px] max-md:items-end max-md:pt-0"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Integrations"
        className="flex max-h-[80vh] w-[680px] max-w-[94vw] flex-col overflow-hidden rounded-2xl border border-[color:var(--c-border)] max-md:w-full max-md:max-w-full max-md:rounded-b-none max-md:rounded-t-2xl max-md:border-b-0 max-md:pb-[env(safe-area-inset-bottom)] bg-[color:var(--c-bg)] shadow-[0_24px_80px_color-mix(in_srgb,var(--c-scrim)_80%,transparent)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-4 max-md:px-3 max-md:pb-2 max-md:pt-3">
          <div className="text-base font-semibold text-[color:var(--c-fg)]">Integrations</div>
          <button
            type="button"
            onClick={onClose}
            title="Close [Esc]"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-hover2)] hover:text-[color:var(--c-fg)]"
          >
            <Icon name="x" size={16} />
          </button>
        </div>
        <ProxyBanner onOpen={() => setProxyOpen(true)} />
        {proxyOpen && <ProxyModal onClose={() => setProxyOpen(false)} />}
        <div className="flex items-center gap-2 px-5 pb-3 max-md:px-3">
          <div className="flex min-w-0 flex-1 items-center gap-3 rounded-md border border-[color:var(--c-border)] px-3.5 py-2 focus-within:border-[color:var(--c-accent)] max-md:gap-2 max-md:px-3">
            <Icon name="search" size={18} className="shrink-0 text-[color:var(--c-muted)]" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKey}
              placeholder="Search stored datasets"
              aria-label="Search stored datasets"
              spellCheck={false}
              autoComplete="off"
              style={{ outline: 'none', boxShadow: 'none' }}
              className="w-full min-w-0 border-0 bg-transparent text-sm text-[color:var(--c-fg)] placeholder:text-[color:var(--c-muted)] max-md:text-ellipsis"
            />
          </div>
          <button
            type="button"
            title="Import data (CSV/JSON)"
            onClick={() => {
              onClose()
              onImport()
            }}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[color:var(--c-strong)] px-3.5 text-sm font-semibold text-[color:var(--c-bg)] hover:bg-[color:var(--c-fg)] max-md:px-3"
          >
            <Icon name="upload" size={14} />
            Import
          </button>
        </div>
        <div className="mx-5 h-px bg-[color:var(--c-border)] max-md:mx-3" />
        <div className="scroll-area min-h-[160px] flex-1 overflow-auto px-5 py-3 max-md:p-3">
          {groups.length === 0 && (
            <div className="py-10 text-center text-sm text-[color:var(--c-muted)]">
              No matching datasets
            </div>
          )}
          <div className="flex flex-col gap-3">
            {groups.map((g) => {
              const shown = !!q || !!open[g.id]
              return (
                <div
                  key={g.id || 'imported'}
                  className="rounded-lg border border-[color:var(--c-border)]"
                >
                  <div className="flex flex-wrap items-center gap-x-3 max-md:gap-0">
                    <button
                      type="button"
                      aria-expanded={shown}
                      onClick={() => setOpen((c) => ({ ...c, [g.id]: !c[g.id] }))}
                      className="flex min-w-0 flex-1 items-center gap-3 py-3 ps-4 text-start max-md:basis-full max-md:pb-3 max-md:pe-3 max-md:ps-3"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[color:var(--c-border)] text-xs font-bold text-[color:var(--c-strong)]">
                        {g.api ? (
                          <ProviderIcon id={g.api.id} name={g.api.name ?? g.name} size={36} />
                        ) : (
                          <Icon name="folder-open" size={16} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 max-md:flex-wrap max-md:gap-1">
                          <span className="truncate text-sm max-md:w-full font-semibold text-[color:var(--c-fg)]">
                            {g.name}
                          </span>
                          {g.api && <Badge api={g.api} />}
                          {g.api && (
                            <span className="shrink-0 rounded-full border border-[color:var(--c-border)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--c-muted)]">
                              Proxy needed
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-[11px] text-[color:var(--c-muted)]">
                          {g.api ? offers(g.api) : 'CSV and JSON you imported'}
                        </span>
                      </span>
                    </button>
                    {g.api && (
                      <ConnectButton
                        api={g.api}
                        open={connecting === g.id}
                        onToggle={() => setConnecting(connecting === g.id ? null : g.id)}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setOpen((c) => ({ ...c, [g.id]: !c[g.id] }))}
                      title={shown ? 'Hide datasets' : 'Show datasets'}
                      className="flex h-10 basis-full shrink-0 items-center justify-between rounded-b-lg border-t border-[color:var(--c-border)] px-4 text-xs font-semibold text-[color:var(--c-muted)] hover:bg-[color:var(--c-hover2)] hover:text-[color:var(--c-fg)] max-md:px-3"
                    >
                      {g.items.length} saved ·{' '}
                      {fmtBytes(g.items.reduce((s, d) => s + (sizes[d.name] ?? 0), 0))}
                      <Icon
                        name="chevron-up"
                        size={12}
                        style={{ transform: shown ? undefined : 'rotate(180deg)' }}
                      />
                    </button>
                  </div>
                  {g.api && connecting === g.id && (
                    <Flow api={g.api} onDone={() => setConnecting(null)} />
                  )}
                  {shown && (
                    <div className="border-t border-[color:var(--c-border)] p-1">
                      {g.items.length === 0 && (
                        <div className="px-4 py-2 text-xs text-[color:var(--c-muted)]">
                          {g.api
                            ? 'Nothing saved yet. Open a symbol to cache it.'
                            : 'Nothing imported yet. Use the Import button.'}
                        </div>
                      )}
                      {g.items.map((d) => (
                        <div
                          key={d.name}
                          className="group flex items-center rounded-md pe-2 hover:bg-[color:var(--c-border)] max-md:flex-wrap max-md:rounded-none max-md:border-b max-md:border-[color:var(--c-border)] max-md:px-2 max-md:pb-2 max-md:last:border-b-0"
                        >
                          <button
                            type="button"
                            onClick={() => pick(d.name)}
                            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-start max-md:basis-full max-md:flex-col max-md:items-start max-md:gap-1 max-md:px-1 max-md:pb-2 max-md:pt-3"
                          >
                            <span
                              className={
                                'min-w-0 flex-1 truncate text-sm font-semibold max-md:w-full max-md:flex-none ' +
                                (d.name === active
                                  ? 'text-[color:var(--c-accent)]'
                                  : 'text-[color:var(--c-fg)]')
                              }
                            >
                              {d.label}
                            </span>
                            <span className="shrink-0 text-end text-xs text-[color:var(--c-muted)] max-md:hidden">
                              {summary(infos.find((x) => x.name === d.name))}
                              {sizes[d.name] !== undefined ? ' · ' + fmtBytes(sizes[d.name]) : ''}
                            </span>
                            <span className="flex w-full flex-col gap-0.5 text-xs text-[color:var(--c-muted)] md:hidden">
                              <span>
                                {summaryParts(infos.find((x) => x.name === d.name)).count}
                                {sizes[d.name] !== undefined ? ' · ' + fmtBytes(sizes[d.name]) : ''}
                              </span>
                              <span>
                                {summaryParts(infos.find((x) => x.name === d.name)).range}
                              </span>
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center max-md:w-full max-md:gap-2 max-md:px-1">
                            {(['csv', 'json'] as const).map((kind) => (
                              <button
                                key={kind}
                                type="button"
                                title={'Export ' + d.label + ' as ' + kind.toUpperCase()}
                                onClick={() => void download(d.name, d.label, kind)}
                                className="flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[10px] font-semibold uppercase text-[color:var(--c-muted)] hover:bg-[color:var(--c-bg)] hover:text-[color:var(--c-fg)] max-md:h-9 max-md:gap-1.5 max-md:border max-md:border-[color:var(--c-border)] max-md:px-3 max-md:text-xs"
                              >
                                <Icon name="download" size={12} />
                                {kind}
                              </button>
                            ))}
                            <button
                              type="button"
                              title={'Delete ' + d.label}
                              aria-label={'Delete ' + d.label}
                              onClick={() => {
                                onDelete(d.name)
                                inputRef.current?.focus()
                              }}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-bg)] hover:text-[color:var(--c-down)] max-md:ms-auto max-md:h-9 max-md:w-9 max-md:border max-md:border-[color:var(--c-border)]"
                            >
                              <Icon name="trash-2" size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, DragEvent, ReactNode } from 'react'
import { Icon } from './Icon'
import { areaCls, fieldCls } from './Field'
import {
  STATUSES,
  blank,
  captureChart,
  effectiveOutcome,
  metricsOf,
  shrinkImage,
  useJournal
} from '../workspace/journalStore'
import type { JournalEntry, JournalKind, Outcome } from '../workspace/journalStore'

const muted = 'text-[color:var(--c-muted)]'
const field = fieldCls(true) + ' w-full'
const area = areaCls(true) + ' w-full'
const iconBtn =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)] ' +
  muted
const tool =
  'flex h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-semibold hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)] ' +
  muted
const chip =
  'flex items-center gap-1 rounded-full bg-[color:var(--c-raised)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--c-fg2)]'

const KINDS: [JournalKind, string][] = [
  ['trade', 'Trades'],
  ['strategy', 'Strategies']
]
const OUTCOMES: [Outcome, string, string][] = [
  ['win', 'Win', 'var(--c-up)'],
  ['loss', 'Loss', 'var(--c-down)'],
  ['be', 'BE', 'var(--c-muted)']
]
const outColor = (o: Outcome) => OUTCOMES.find((x) => x[0] === o)?.[2] ?? 'var(--c-border)'

const when = (ms: number) =>
  new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
const fmtR = (r: number) => (r >= 0 ? '+' : '-') + Math.abs(r).toFixed(2) + 'R'

const readFile = (f: File) =>
  new Promise<string>((ok, bad) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => bad(new Error('File could not be read'))
    r.readAsDataURL(f)
  })

function inline(s: string): ReactNode[] {
  return s
    .split(/(\*\*[^*]+\*\*)/)
    .map((p, i) =>
      p.startsWith('**') && p.endsWith('**') && p.length > 4 ? (
        <strong key={i}>{p.slice(2, -2)}</strong>
      ) : (
        p
      )
    )
}

/** Small markdown view: headings, bullets, checklists (clickable) and bold. */
function Md({ text, onToggle }: { text: string; onToggle: (line: number) => void }) {
  return (
    <div className="flex flex-col gap-1 text-xs leading-relaxed text-[color:var(--c-fg)]">
      {text.split('\n').map((l, i) => {
        const h = /^(#{1,3}) (.*)/.exec(l)
        if (h)
          return (
            <div
              key={i}
              className={
                'font-semibold text-[color:var(--c-strong)] ' +
                (h[1].length === 1 ? 'text-sm' : 'mt-1 text-xs uppercase tracking-wide')
              }
            >
              {inline(h[2])}
            </div>
          )
        const c = /^- \[( |x)\] ?(.*)/i.exec(l)
        if (c) {
          const done = c[1].toLowerCase() === 'x'
          return (
            <label key={i} className="flex cursor-pointer items-start gap-1.5">
              <input
                type="checkbox"
                checked={done}
                onChange={() => onToggle(i)}
                className="mt-0.5 accent-[color:var(--c-accent)]"
              />
              <span className={done ? 'line-through ' + muted : ''}>{inline(c[2])}</span>
            </label>
          )
        }
        const b = /^[-*] (.*)/.exec(l)
        if (b)
          return (
            <div key={i} className="flex gap-1.5">
              <span className={muted}>•</span>
              <span>{inline(b[1])}</span>
            </div>
          )
        return l.trim() === '' ? <div key={i} className="h-1" /> : <p key={i}>{inline(l)}</p>
      })}
    </div>
  )
}

function Num({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <label className="min-w-0">
      <span className={'mb-0.5 block text-[10px] ' + muted}>{label}</span>
      <input
        className={field + ' font-mono'}
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const entry = useJournal((s) => s.entries.find((e) => e.id === id))
  const update = useJournal((s) => s.update)
  const remove = useJournal((s) => s.remove)
  const [title, setTitle] = useState(entry?.title ?? '')
  const [text, setText] = useState(entry?.text ?? '')
  const [preview, setPreview] = useState(false)
  const [tag, setTag] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState<number | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const latest = useRef({ title, text })
  latest.current = { title, text }

  const flush = () => {
    const cur = useJournal.getState().entries.find((e) => e.id === id)
    const { title: t, text: x } = latest.current
    if (cur && (cur.title !== t || cur.text !== x)) update(id, { title: t, text: x })
  }
  // typing is saved shortly after the last key, and once more when the editor closes
  useEffect(() => {
    const t = setTimeout(flush, 500)
    return () => clearTimeout(t)
  }, [title, text])
  useEffect(() => flush, [])
  useEffect(() => {
    if (zoom === null) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setZoom(null)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [zoom])

  if (!entry) return null
  const set = (patch: Partial<JournalEntry>) => update(id, patch)
  const setField = (k: string, v: string) => set({ fields: { ...entry.fields, [k]: v } })
  const addShots = (urls: string[]) => {
    const cur = useJournal.getState().entries.find((e) => e.id === id)
    update(id, {
      shots: [...(cur?.shots ?? []), ...urls.map((url) => ({ url, caption: '' }))]
    })
  }
  const addFiles = async (files: File[]) => {
    try {
      const imgs = files.filter((f) => f.type.startsWith('image/'))
      addShots(await Promise.all(imgs.map(async (f) => shrinkImage(await readFile(f)))))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const shoot = async () => {
    setBusy(true)
    setError('')
    try {
      addShots([await captureChart()])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const paste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    e.preventDefault()
    void addFiles(files)
  }
  const drop = (e: DragEvent) => {
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    e.preventDefault()
    void addFiles(files)
  }

  const edit = (fn: (v: string, a: number, b: number) => [string, number, number]) => {
    const el = area.current
    if (!el) return
    const [next, a, b] = fn(text, el.selectionStart, el.selectionEnd)
    setText(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(a, b)
    })
  }
  const wrap = (m: string) =>
    edit((v, a, b) => [
      v.slice(0, a) + m + v.slice(a, b) + m + v.slice(b),
      a + m.length,
      b + m.length
    ])
  const prefix = (p: string) =>
    edit((v, a, b) => {
      const s = a === 0 ? 0 : v.lastIndexOf('\n', a - 1) + 1
      return [v.slice(0, s) + p + v.slice(s), a + p.length, b + p.length]
    })
  const toggleLine = (i: number) => {
    const lines = text.split('\n')
    lines[i] = /^- \[x\]/i.test(lines[i])
      ? lines[i].replace(/^- \[x\]/i, '- [ ]')
      : lines[i].replace(/^- \[ \]/, '- [x]')
    setText(lines.join('\n'))
  }
  const addTag = () => {
    const t = tag.trim().replace(/^#/, '').toLowerCase()
    setTag('')
    if (t && !entry.tags.includes(t)) set({ tags: [...entry.tags, t] })
  }

  const m = metricsOf(entry.fields)
  const oc = effectiveOutcome(entry)

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-2 scroll-area"
      onPaste={paste}
      onDragOver={(e) => e.preventDefault()}
      onDrop={drop}
    >
      <div className="flex items-center gap-1">
        <button type="button" onClick={onBack} className={iconBtn} title="Back" aria-label="Back">
          <Icon name="chevron-left" size={14} />
        </button>
        <span className={'min-w-0 flex-1 truncate text-[10px] ' + muted}>
          {entry.symbol} {entry.tf} · {when(entry.time)}
        </span>
        <button
          type="button"
          title={entry.pinned ? 'Unpin' : 'Pin to top'}
          aria-label="Pin"
          className={iconBtn + (entry.pinned ? ' !text-[color:var(--c-accent)]' : '')}
          onClick={() => set({ pinned: !entry.pinned })}
        >
          <Icon name="star" size={13} fill={entry.pinned ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          title="Delete entry"
          aria-label="Delete entry"
          className={iconBtn + ' hover:!text-[color:var(--c-down)]'}
          onClick={() => {
            remove(id)
            onBack()
          }}
        >
          <Icon name="trash-2" size={13} />
        </button>
      </div>

      <input
        className={field + ' text-sm font-semibold'}
        placeholder="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />

      {entry.kind === 'trade' ? (
        <div className="rounded-lg border border-[color:var(--c-border)] p-2">
          <div className="mb-2 flex gap-1.5">
            {(['long', 'short'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setField('side', s)}
                className={
                  'h-7 flex-1 rounded-md border text-xs font-semibold ' +
                  ((entry.fields.side ?? 'long') === s
                    ? 'border-transparent bg-[color:var(--c-accent)] text-[color:var(--c-on-accent)]'
                    : 'border-[color:var(--c-border)] hover:text-[color:var(--c-strong)] ' + muted)
                }
              >
                {s === 'long' ? 'Long' : 'Short'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            <Num
              label="Entry"
              value={entry.fields.entry ?? ''}
              onChange={(v) => setField('entry', v)}
            />
            <Num
              label="Stop"
              value={entry.fields.stop ?? ''}
              onChange={(v) => setField('stop', v)}
            />
            <Num
              label="Target"
              value={entry.fields.target ?? ''}
              onChange={(v) => setField('target', v)}
            />
            <Num
              label="Exit"
              value={entry.fields.exit ?? ''}
              onChange={(v) => setField('exit', v)}
            />
          </div>
          <div className="mt-2 flex items-center gap-2 text-[11px]">
            <span className={muted}>Plan {m.rr === null ? '-' : '1 : ' + m.rr.toFixed(2)}</span>
            <span
              className="ms-auto font-mono font-semibold"
              style={{
                color: m.r === null ? undefined : m.r >= 0 ? 'var(--c-up)' : 'var(--c-down)'
              }}
            >
              {m.r === null ? '' : fmtR(m.r)}
            </span>
          </div>
          <div className="mt-2 flex gap-1.5">
            {OUTCOMES.map(([o, label, color]) => (
              <button
                key={o}
                type="button"
                onClick={() => set({ outcome: entry.outcome === o ? '' : o })}
                className="h-6 flex-1 rounded-md border text-[11px] font-semibold"
                style={{
                  borderColor: oc === o ? color : 'var(--c-border)',
                  color: oc === o ? color : undefined
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setField('status', s)}
              className={
                'h-6 rounded-full px-2.5 text-[11px] font-semibold ' +
                ((entry.fields.status ?? STATUSES[0]) === s
                  ? 'bg-[color:var(--c-accent)] text-[color:var(--c-on-accent)]'
                  : 'bg-[color:var(--c-raised)] hover:text-[color:var(--c-strong)] ' + muted)
              }
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            title={n + ' of 5'}
            aria-label={'Rate ' + n}
            onClick={() => set({ rating: entry.rating === n ? 0 : n })}
            className={iconBtn + (n <= entry.rating ? ' !text-[color:var(--c-warn)]' : '')}
          >
            <Icon name="star" size={14} fill={n <= entry.rating ? 'currentColor' : 'none'} />
          </button>
        ))}
        <span className={'ms-1 text-[10px] ' + muted}>
          {entry.kind === 'trade' ? 'Execution quality' : 'Confidence'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {entry.tags.map((t) => (
          <span key={t} className={chip}>
            #{t}
            <button
              type="button"
              aria-label={'Remove tag ' + t}
              className="hover:text-[color:var(--c-down)]"
              onClick={() => set({ tags: entry.tags.filter((x) => x !== t) })}
            >
              <Icon name="x" size={10} />
            </button>
          </span>
        ))}
        <input
          className="min-w-20 flex-1 bg-transparent text-[11px] text-[color:var(--c-fg)] outline-none placeholder:text-[color:var(--c-muted)]"
          placeholder="Add tag, press Enter"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              addTag()
            }
          }}
          onBlur={addTag}
        />
      </div>

      <div className="flex items-center gap-0.5 border-b border-[color:var(--c-border)] pb-1">
        {!preview && (
          <>
            <button type="button" title="Bold" className={tool} onClick={() => wrap('**')}>
              B
            </button>
            <button type="button" title="Heading" className={tool} onClick={() => prefix('## ')}>
              H
            </button>
            <button type="button" title="Bullet" className={tool} onClick={() => prefix('- ')}>
              •
            </button>
            <button
              type="button"
              title="Checklist"
              className={tool}
              onClick={() => prefix('- [ ] ')}
            >
              ☐
            </button>
          </>
        )}
        <button
          type="button"
          title={preview ? 'Edit' : 'Preview'}
          aria-label={preview ? 'Edit' : 'Preview'}
          className={iconBtn + ' ms-auto'}
          onClick={() => setPreview((v) => !v)}
        >
          <Icon name={preview ? 'pencil' : 'eye'} size={13} />
        </button>
      </div>
      {preview ? (
        <div className="min-h-40">
          <Md text={text} onToggle={toggleLine} />
        </div>
      ) : (
        <textarea
          ref={area}
          className={area + ' min-h-48 flex-1 resize-y font-mono leading-relaxed'}
          placeholder="Write here. Use the toolbar for headings, bullets and checklists."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => void shoot()}
        className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-[color:var(--c-accent)] text-xs font-semibold text-[color:var(--c-on-accent)] hover:brightness-110 disabled:opacity-50"
      >
        <Icon name="camera" size={14} />
        {busy ? 'Capturing...' : 'Capture chart'}
      </button>
      <p className={'text-[10px] ' + muted}>You can also paste or drop images here.</p>
      {error && <p className="text-xs text-[color:var(--c-down)]">{error}</p>}
      <div className="flex flex-col gap-2">
        {entry.shots.map((s, i) => (
          <div
            key={i}
            className="group relative overflow-hidden rounded-md border border-[color:var(--c-border)]"
          >
            <img
              src={s.url}
              alt={s.caption || 'Screenshot ' + (i + 1)}
              className="max-h-40 w-full cursor-zoom-in object-cover"
              onClick={() => setZoom(i)}
            />
            <input
              className="w-full border-t border-[color:var(--c-border)] bg-transparent px-2 py-1 text-[11px] text-[color:var(--c-fg)] outline-none placeholder:text-[color:var(--c-muted)]"
              placeholder="Caption"
              value={s.caption}
              onChange={(e) =>
                set({
                  shots: entry.shots.map((x, j) =>
                    j === i ? { ...x, caption: e.target.value } : x
                  )
                })
              }
            />
            <button
              type="button"
              title="Remove screenshot"
              aria-label="Remove screenshot"
              onClick={() => set({ shots: entry.shots.filter((_, j) => j !== i) })}
              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-[color:var(--c-bg)]/80 text-[color:var(--c-fg)] opacity-0 hover:text-[color:var(--c-down)] group-hover:opacity-100 max-md:opacity-100"
            >
              <Icon name="trash-2" size={12} />
            </button>
          </div>
        ))}
      </div>
      {zoom !== null && entry.shots[zoom] && (
        <div
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-2 bg-black/80 p-4"
          onClick={() => setZoom(null)}
        >
          <img
            src={entry.shots[zoom].url}
            alt={entry.shots[zoom].caption || 'Screenshot'}
            className="max-h-[85vh] max-w-full rounded-md"
          />
          {entry.shots[zoom].caption && (
            <span className="text-xs text-white">{entry.shots[zoom].caption}</span>
          )}
        </div>
      )}
    </div>
  )
}

/** Trade journal and strategy-building journal: structured notes with chart screenshots, stored on this device. */
export function JournalPanel({ symbol, tf }: { symbol: string; tf: string }) {
  const entries = useJournal((s) => s.entries)
  const add = useJournal((s) => s.add)
  const update = useJournal((s) => s.update)
  const [kind, setKind] = useState<JournalKind>('trade')
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [tagF, setTagF] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const ofKind = useMemo(() => entries.filter((e) => e.kind === kind), [entries, kind])
  const tags = useMemo(() => [...new Set(ofKind.flatMap((e) => e.tags))].sort(), [ofKind])
  const needle = q.trim().toLowerCase()
  const list = ofKind
    .filter(
      (e) =>
        (!tagF || e.tags.includes(tagF)) &&
        (!needle ||
          (e.title + ' ' + e.text + ' ' + e.symbol + ' ' + e.tags.join(' '))
            .toLowerCase()
            .includes(needle))
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated)

  // results of the trade entries that have an outcome
  const stats = useMemo(() => {
    let wins = 0
    let decided = 0
    let totalR = 0
    let rN = 0
    for (const e of ofKind) {
      const o = effectiveOutcome(e)
      if (o) {
        decided++
        if (o === 'win') wins++
      }
      const { r } = metricsOf(e.fields)
      if (r !== null) {
        totalR += r
        rN++
      }
    }
    return {
      decided,
      rate: decided ? (wins / decided) * 100 : 0,
      totalR,
      avgR: rN ? totalR / rN : 0,
      rN
    }
  }, [ofKind])

  const create = () => setOpen(add(blank(kind, symbol, tf)))
  const quick = async () => {
    setBusy(true)
    setError('')
    try {
      const url = await captureChart()
      setOpen(add({ ...blank(kind, symbol, tf), shots: [{ url, caption: '' }] }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const exportMd = () => {
    const out = ofKind
      .map((e) => {
        const head = [e.symbol + ' ' + e.tf, when(e.time), e.tags.map((t) => '#' + t).join(' ')]
        const f = Object.entries(e.fields)
          .filter(([, v]) => v)
          .map(([k, v]) => k + ': ' + v)
        return [
          '# ' + (e.title || 'Untitled'),
          head.filter(Boolean).join(' · '),
          f.join(' · '),
          e.text,
          ...e.shots.map((s) => '![' + s.caption + '](' + s.url + ')')
        ]
          .filter(Boolean)
          .join('\n\n')
      })
      .join('\n\n---\n\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([out], { type: 'text/markdown' }))
    a.download = 'journal-' + kind + 's.md'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const tabCls = (k: JournalKind) =>
    'flex flex-1 items-center justify-center gap-1 border-b-2 px-1.5 py-2 text-[11px] font-semibold ' +
    (kind === k
      ? 'border-[color:var(--c-accent)] text-[color:var(--c-strong)]'
      : 'border-transparent hover:text-[color:var(--c-fg)] ' + muted)

  return (
    <aside className="flex min-h-0 w-full flex-1 flex-col bg-[color:var(--c-bg)]">
      <div className="flex items-center gap-1 px-3 pb-1 pt-2.5">
        <span className={'me-auto text-[11px] font-semibold uppercase tracking-wide ' + muted}>
          Journal
        </span>
        <button
          type="button"
          title="Export as Markdown"
          aria-label="Export as Markdown"
          disabled={ofKind.length === 0}
          onClick={exportMd}
          className={iconBtn + ' disabled:opacity-40'}
        >
          <Icon name="download" size={13} />
        </button>
        <button
          type="button"
          title="New note with a screenshot of the chart"
          aria-label="New note with screenshot"
          disabled={busy}
          onClick={() => void quick()}
          className={iconBtn + ' disabled:opacity-40'}
        >
          <Icon name="camera" size={13} />
        </button>
        <button
          type="button"
          onClick={create}
          className="flex items-center gap-1 rounded-md bg-[color:var(--c-accent)] px-2 py-1 text-[11px] text-[color:var(--c-on-accent)] hover:brightness-125"
        >
          <Icon name="plus" size={12} />
          New
        </button>
      </div>
      {open ? (
        <Editor key={open} id={open} onBack={() => setOpen(null)} />
      ) : (
        <>
          <div className="flex border-b border-[color:var(--c-border)]" role="tablist">
            {KINDS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                className={tabCls(k)}
                onClick={() => {
                  setKind(k)
                  setTagF(null)
                }}
              >
                {label}
                <span className="rounded-full bg-[color:var(--c-raised)] px-1.5 text-[10px] font-medium text-[color:var(--c-fg2)]">
                  {entries.filter((e) => e.kind === k).length}
                </span>
              </button>
            ))}
          </div>
          {kind === 'trade' && stats.decided + stats.rN > 0 && (
            <div className="grid grid-cols-3 gap-2 border-b border-[color:var(--c-border)] px-3 py-2">
              <div>
                <div className={'text-[10px] ' + muted}>Win rate</div>
                <div className="font-mono text-xs font-semibold">
                  {stats.decided ? stats.rate.toFixed(0) + '%' : '-'}
                </div>
              </div>
              <div>
                <div className={'text-[10px] ' + muted}>Total R</div>
                <div
                  className="font-mono text-xs font-semibold"
                  style={{ color: stats.totalR >= 0 ? 'var(--c-up)' : 'var(--c-down)' }}
                >
                  {stats.rN ? fmtR(stats.totalR) : '-'}
                </div>
              </div>
              <div>
                <div className={'text-[10px] ' + muted}>Avg R</div>
                <div className="font-mono text-xs font-semibold">
                  {stats.rN ? fmtR(stats.avgR) : '-'}
                </div>
              </div>
            </div>
          )}
          <div className="p-2 pb-0">
            <input
              className={field}
              placeholder="Search notes, symbols, tags"
              aria-label="Search notes"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1 px-2 pt-2">
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTagF(tagF === t ? null : t)}
                  className={
                    chip +
                    (tagF === t
                      ? ' !bg-[color:var(--c-accent)] !text-[color:var(--c-on-accent)]'
                      : '')
                  }
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
          {error && <p className="px-3 pt-2 text-xs text-[color:var(--c-down)]">{error}</p>}
          <div className="flex flex-1 flex-col gap-1.5 overflow-auto p-2 scroll-area">
            {list.length === 0 && (
              <p className={'px-4 py-8 text-center text-xs leading-relaxed ' + muted}>
                {kind === 'trade'
                  ? 'No trade notes yet. Press New for a template, or the camera to start from a chart screenshot.'
                  : 'No strategy notes yet. Press New to log an idea, a test or a result.'}
              </p>
            )}
            {list.map((e) => {
              const o = effectiveOutcome(e)
              const { r } = metricsOf(e.fields)
              return (
                <div
                  key={e.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpen(e.id)}
                  onKeyDown={(k) => k.key === 'Enter' && setOpen(e.id)}
                  className="flex cursor-pointer gap-2 rounded-lg border border-[color:var(--c-border)] bg-[color:var(--c-raised)]/40 p-2 text-start hover:border-[color:var(--c-border2)]"
                  style={
                    e.kind === 'trade' && o
                      ? { borderInlineStartColor: outColor(o), borderInlineStartWidth: 3 }
                      : undefined
                  }
                >
                  {e.shots[0] && (
                    <img
                      src={e.shots[0].url}
                      alt=""
                      className="h-12 w-16 shrink-0 rounded object-cover"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[color:var(--c-strong)]">
                        {e.title || 'Untitled'}
                      </span>
                      {e.kind === 'trade' && r !== null && (
                        <span
                          className="shrink-0 font-mono text-[11px] font-semibold"
                          style={{ color: r >= 0 ? 'var(--c-up)' : 'var(--c-down)' }}
                        >
                          {fmtR(r)}
                        </span>
                      )}
                      {e.kind === 'strategy' && (
                        <span className={chip + ' shrink-0'}>{e.fields.status ?? STATUSES[0]}</span>
                      )}
                      <button
                        type="button"
                        title={e.pinned ? 'Unpin' : 'Pin to top'}
                        aria-label="Pin"
                        className={
                          'shrink-0 ' +
                          (e.pinned
                            ? 'text-[color:var(--c-accent)]'
                            : 'opacity-40 hover:opacity-100')
                        }
                        onClick={(ev) => {
                          ev.stopPropagation()
                          update(e.id, { pinned: !e.pinned })
                        }}
                      >
                        <Icon name="star" size={12} fill={e.pinned ? 'currentColor' : 'none'} />
                      </button>
                    </span>
                    <span className={'block truncate text-[11px] ' + muted}>
                      {e.text
                        .split('\n')
                        .find((l) => l.trim() && !l.startsWith('#'))
                        ?.replace(/^[-*] (\[.\] )?/, '') || 'No text'}
                    </span>
                    <span className={'block truncate text-[10px] ' + muted}>
                      {e.symbol} {e.tf} · {when(e.updated)}
                      {e.shots.length > 0 ? ' · ' + e.shots.length + ' img' : ''}
                      {e.tags.length > 0 ? ' · ' + e.tags.map((t) => '#' + t).join(' ') : ''}
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        </>
      )}
    </aside>
  )
}

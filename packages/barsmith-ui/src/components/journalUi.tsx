import type { ReactNode } from 'react'
import { areaCls, fieldCls } from './Field'
import type { JournalKind, Outcome } from '../workspace/journalStore'

// Shared class strings, constants, formatters and small views of the journal panel (JournalPanel.tsx).
import { muted } from './uiTokens'
export { muted }
export const field = fieldCls(true) + ' w-full'
export const area = areaCls(true) + ' w-full'
export const iconBtn =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)] ' +
  muted
export const tool =
  'flex h-6 min-w-6 items-center justify-center rounded px-1.5 text-xs font-semibold hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)] ' +
  muted
export const chip =
  'flex items-center gap-1 rounded-full bg-[color:var(--c-raised)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--c-fg2)]'

export const KINDS: [JournalKind, string][] = [
  ['trade', 'Trades'],
  ['strategy', 'Strategies']
]
export const OUTCOMES: [Outcome, string, string][] = [
  ['win', 'Win', 'var(--c-up)'],
  ['loss', 'Loss', 'var(--c-down)'],
  ['be', 'BE', 'var(--c-muted)']
]
export const outColor = (o: Outcome) => OUTCOMES.find((x) => x[0] === o)?.[2] ?? 'var(--c-border)'

export const when = (ms: number) =>
  new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
export const fmtR = (r: number) => (r >= 0 ? '+' : '-') + Math.abs(r).toFixed(2) + 'R'

export const readFile = (f: File) =>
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
export function Md({ text, onToggle }: { text: string; onToggle: (line: number) => void }) {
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

export function Num({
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

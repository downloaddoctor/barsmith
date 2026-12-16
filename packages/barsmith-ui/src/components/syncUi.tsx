import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { GHOST_BTN } from './Field'
import type { Mode, Sec } from '../sync/sync'
import type { Layout } from '../chart/layoutManager'

// same look as the proxy window (ProxySetup.tsx): status card, numbered steps, promises
export const muted = 'text-[color:var(--c-muted)]'
export const fg = 'text-[color:var(--c-fg)]'
export const line = 'border-[color:var(--c-border)]'
export const bold = 'font-semibold ' + fg
export const primary =
  'h-8 shrink-0 rounded-md bg-[color:var(--c-strong)] px-3 text-xs font-semibold text-[color:var(--c-bg)] hover:bg-[color:var(--c-fg)] disabled:opacity-40'
export const ghost = GHOST_BTN + ' !h-8 shrink-0'
export const box = (hi?: boolean) =>
  'rounded-lg border ' + (hi ? 'border-[color:var(--c-accent)]' : line)
export const pick = (on: boolean) =>
  'rounded-lg border ' +
  (on
    ? 'border-[color:var(--c-accent)] bg-[color:var(--c-raised)] ' + fg
    : line + ' hover:bg-[color:var(--c-hover2)] ' + muted)

export const MODES: { id: Mode; title: string; text: string; icon: string }[] = [
  {
    id: 'all',
    title: 'All',
    text: 'Everything, including broker and API access tokens. An exact copy.',
    icon: 'copy'
  },
  { id: 'public', title: 'Public', text: 'Everything except access tokens.', icon: 'shield-check' },
  {
    id: 'custom',
    title: 'Custom',
    text: 'Choose what to sync. Save the choice as a template.',
    icon: 'settings'
  }
]

export const GROUPS: { title: string; secs: Sec[] }[] = [
  { title: 'Chart', secs: ['appearance', 'toolbar', 'templates', 'drawings', 'notes', 'alerts'] },
  { title: 'Library', secs: ['watchlist', 'scripts', 'journal'] },
  { title: 'Trading', secs: ['orders', 'paper'] },
  { title: 'Private', secs: ['credentials'] }
]

export const PROMISES: { icon: string; title: string; text: string }[] = [
  { icon: 'cloud-off', title: 'No cloud', text: 'Your own server relays and stores nothing.' },
  { icon: 'shield-check', title: 'You approve', text: 'A device asks before it connects.' },
  { icon: 'eye', title: 'Viewing is safe', text: 'Their layout never replaces yours.' },
  { icon: 'hard-drive', title: 'Local first', text: 'Each device keeps its own copy.' }
]

export const ago = (t?: number) => {
  if (!t) return ''
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  return s < 5 ? 'just now' : s < 60 ? s + 's ago' : Math.round(s / 60) + 'm ago'
}

export const kindIcon = (name: string) => (/^phone/i.test(name) ? 'smartphone' : 'laptop')

// content only (ids of indicators differ between devices), so a layout both sides hold is recognised
export const signature = (l: Layout) =>
  JSON.stringify([
    Object.entries(l.drawings)
      .filter(([, d]) => d.length > 0)
      .sort(([a], [b]) => a.localeCompare(b)),
    l.indicators.map((i) => [i.type, i.params]),
    l.scriptIndicators.map((i) => [i.source, i.inputs])
  ])

export const summary = (l: Layout) =>
  Object.values(l.drawings).reduce((n, d) => n + d.length, 0) +
  ' drawings · ' +
  (l.indicators.length + l.scriptIndicators.length) +
  ' indicators'

export function Heading({ children }: { children: ReactNode }) {
  return <h3 className={'mb-2 text-sm ' + bold}>{children}</h3>
}

export function Avatar({ name, on }: { name: string; on?: boolean }) {
  return (
    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--c-raised)]">
      <Icon name={kindIcon(name)} size={20} />
      {on !== undefined && (
        <span
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-[color:var(--c-bg)]"
          style={{ background: on ? 'var(--c-up)' : 'var(--c-muted)' }}
        />
      )}
    </span>
  )
}

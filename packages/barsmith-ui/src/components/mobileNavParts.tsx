import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { useGrowOnly } from './useGrowOnly'

// Presentation pieces of the phone navigation sheets (MobileNav.tsx): Card, Section, Row, SheetFrame.

export function Card({
  icon,
  label,
  active,
  onClick
}: {
  icon: string
  label: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        'flex min-h-[4.5rem] w-full flex-col items-center justify-center gap-1.5 rounded-lg border px-1 text-center text-[11px] transition-colors ' +
        (active
          ? 'border-[color:var(--c-accent)] bg-[color:var(--c-accent)]/15 text-[color:var(--c-strong)]'
          : 'border-[color:var(--c-border)] bg-[color:var(--c-bg)] text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
      }
    >
      <Icon name={icon} size={22} />
      <span className="w-full truncate">{label}</span>
    </button>
  )
}

export function Section({ children }: { children: ReactNode }) {
  return (
    <div className="px-1 pb-1.5 pt-4 text-[10px] font-semibold uppercase tracking-wide text-[color:var(--c-muted)] first:pt-1">
      {children}
    </div>
  )
}

export function Row({
  label,
  active,
  onClick
}: {
  label: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        'flex min-h-11 w-full items-center rounded-md px-3 text-start text-xs ' +
        (active
          ? 'bg-[color:var(--c-accent)]/20 font-medium text-[color:var(--c-strong)]'
          : 'text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
      }
    >
      {label}
    </button>
  )
}

export function SheetFrame({
  title,
  onClose,
  fixed,
  children
}: {
  title: string
  onClose: () => void
  // height only grows while open, for sheets whose content changes height (tabs)
  fixed?: boolean
  children: ReactNode
}) {
  const sheetRef = useGrowOnly(fixed, '80dvh')
  return (
    <div
      className="fixed inset-0 z-[var(--z-sheet)] flex items-end bg-[color:var(--c-scrim)]/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-label={title}
        className="flex max-h-[80dvh] w-full flex-col rounded-t-2xl border-t border-[color:var(--c-border)] bg-[color:var(--c-bg)] pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.35)]"
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-[color:var(--c-border2)]" />
        <div className="flex shrink-0 items-center justify-between border-b border-[color:var(--c-line)] px-3 pb-2 pt-1">
          <h2 className="text-base font-semibold text-[color:var(--c-strong)]">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-md text-[color:var(--c-fg2)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)]"
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 overflow-auto p-3">{children}</div>
      </div>
    </div>
  )
}

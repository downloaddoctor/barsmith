// Shared compact rail button: same colours and hover/active look as before, only smaller (h-9 w-9)
// so the left and right rails are equally narrow and tightly packed.
export function railBtn(on: boolean, side: 'start' | 'end'): string {
  const base =
    'flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-[color:var(--c-border)] max-md:shrink-0 '
  if (side === 'start')
    return (
      base +
      (on ? 'bg-[color:var(--c-raised)] text-[color:var(--c-strong)]' : 'text-[color:var(--c-fg)]')
    )
  return (
    base +
    (on
      ? 'bg-[color:var(--c-border)] text-[color:var(--c-fg)]'
      : 'text-[color:var(--c-muted)] hover:text-[color:var(--c-fg)]')
  )
}

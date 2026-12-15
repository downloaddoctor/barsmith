import { Icon } from './Icon'
import { useStore } from '../state/store'
import { TOOL_LABELS, TOOL_ICONS } from './toolMeta'

export function ObjectsPanel() {
  const drawings = useStore((s) => s.drawings)
  const selectedId = useStore((s) => s.selectedId)
  const selectedIds = useStore((s) => s.selectedIds)
  const lockAll = useStore((s) => s.lockAll)
  const selectDrawing = useStore((s) => s.selectDrawing)
  const removeDrawing = useStore((s) => s.removeDrawing)
  const toggleVisible = useStore((s) => s.toggleVisible)
  const toggleLocked = useStore((s) => s.toggleLocked)

  return (
    <aside className="flex min-h-0 w-full flex-1 flex-col bg-[color:var(--c-bg)]">
      <div className="border-b border-[color:var(--c-border)] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[color:var(--c-muted)]">
        Object Tree
      </div>
      <div className="flex-1 overflow-auto scroll-area p-1.5">
        {drawings.length === 0 && (
          <p className="px-2 py-3 text-xs text-[color:var(--c-muted)]">
            No drawings yet. Pick a tool from the left toolbar.
          </p>
        )}
        {drawings.map((d, i) => {
          const hidden = d.visible === false
          const locked = !!d.locked || lockAll
          const isSel = selectedId === d.id || selectedIds.includes(d.id)
          return (
            <div
              key={d.id}
              className={
                'mb-0.5 flex items-center gap-1 rounded-md px-1.5 py-1 ' +
                (isSel ? 'bg-[color:var(--c-accent)]/15' : 'hover:bg-[color:var(--c-border)]')
              }
            >
              <button
                type="button"
                onClick={() => selectDrawing(d.id)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-start"
              >
                <Icon
                  name={TOOL_ICONS[d.tool]}
                  className={'h-3.5 w-3.5 ' + (hidden ? 'opacity-40' : '')}
                />
                <span
                  className={
                    'truncate text-xs ' +
                    (hidden
                      ? 'text-[color:var(--c-border2)] line-through'
                      : 'text-[color:var(--c-fg)]')
                  }
                >
                  {TOOL_LABELS[d.tool]} {i + 1}
                </span>
              </button>
              <button
                type="button"
                title={hidden ? 'Show' : 'Hide'}
                onClick={() => toggleVisible(d.id)}
                className="rounded-md p-0.5 text-[color:var(--c-muted)] hover:text-[color:var(--c-fg)]"
              >
                <Icon
                  name={hidden ? 'eye-off' : 'eye'}
                  className="h-3.5 w-3.5 text-[color:var(--c-fg2)]"
                />
              </button>
              <button
                type="button"
                title={locked ? 'Unlock' : 'Lock'}
                onClick={() => toggleLocked(d.id)}
                className="rounded-md p-0.5 text-[color:var(--c-muted)] hover:text-[color:var(--c-fg)]"
              >
                <Icon
                  name={locked ? 'lock' : 'unlock'}
                  className="h-3.5 w-3.5 text-[color:var(--c-fg2)]"
                />
              </button>
              <button
                type="button"
                title="Delete [Del]"
                onClick={() => removeDrawing(d.id)}
                className="rounded-md p-0.5 text-[color:var(--c-muted)] hover:text-[color:var(--c-down)]"
              >
                <Icon name="trash-2" className="h-3.5 w-3.5 text-[color:var(--c-fg2)]" />
              </button>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

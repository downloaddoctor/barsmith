import { COLOR } from '../state/tokens'
import { DateField, fieldCls, GHOST_BTN } from './Field'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useStore } from '../state/store'
import { Dropdown } from './Dropdown'
import type { Drawing, DrawingStyle, ExtendMode, LevelStyle } from '../state/store'
import { TOOL_LABELS } from './toolMeta'
import { Popup, PopupDivider, PopupEmpty, PopupItem } from './Popup'
import { Modal } from './Modal'
import { ColorPopover, lineOf, flagsOf } from './ColorPopover'
import { TOOL_CAPS, defaultLevels, defaultStyleFor, resolveStyle } from '../state/drawingStyle'

type Tab = 'style' | 'text' | 'coords' | 'visibility'
type Draft = Drawing & { style: DrawingStyle }

const inputCls = fieldCls()
const FONT_SIZES = [10, 11, 12, 13, 14, 16, 20, 24, 32]

const pad = (n: number) => String(n).padStart(2, '0')
const toLocal = (sec: number) => {
  const d = new Date(sec * 1000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const fromLocal = (s: string) => Math.floor(new Date(s).getTime() / 1000)

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 shrink-0 text-xs text-[color:var(--c-fg)]">{label}</span>
      <div className="flex flex-1 items-center gap-2">{children}</div>
    </div>
  )
}

function Check({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: string
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-[color:var(--c-fg)]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="op-check"
      />
      {label}
    </label>
  )
}

export function DrawingSettings() {
  const id = useStore((s) => s.drawingSettingsId)
  const src = useStore((s) => s.drawings.find((d) => d.id === id))
  if (!id || !src) return null
  return <Dialog key={id} src={src} />
}

function Dialog({ src }: { src: Drawing }) {
  const tool = src.tool
  const caps = TOOL_CAPS[tool]
  const templates = useStore((s) => s.drawingTemplates)
  const saveTemplate = useStore((s) => s.saveTemplate)
  const reorderTemplate = useStore((s) => s.reorderTemplate)
  const deleteTemplate = useStore((s) => s.deleteTemplate)
  const commitDrawing = useStore((s) => s.commitDrawing)
  const close = () => useStore.getState().setDrawingSettingsId(null)

  const [tab, setTab] = useState<Tab>('style')
  const [menu, setMenu] = useState(false)
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [draft, setDraft] = useState<Draft>(() => ({
    ...src,
    points: src.points.map((p) => ({ ...p })),
    style: resolveStyle(src)
  }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useStore.getState().setDrawingSettingsId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const st = draft.style
  const setStyle = (patch: Partial<DrawingStyle>) =>
    setDraft((d) => ({ ...d, style: { ...d.style, ...patch } }))
  const levels: LevelStyle[] = st.levels ?? defaultLevels(tool)
  const setLevel = (i: number, patch: Partial<LevelStyle>) =>
    setStyle({ levels: levels.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  const tpls = templates.filter((t) => t.tool === tool)

  const ok = () => {
    commitDrawing(src.id, draft)
    close()
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'style', label: 'Style' },
    ...(caps.text ? [{ id: 'text' as Tab, label: 'Text' }] : []),
    { id: 'coords', label: 'Coordinates' },
    { id: 'visibility', label: 'Visibility' }
  ]

  return (
    <Modal
      title={TOOL_LABELS[tool]}
      onClose={close}
      width="w-[28rem]"
      growOnly
      onCancel={close}
      onOk={ok}
      footerLeft={
        <div className="relative">
          <button type="button" onClick={() => setMenu((m) => !m)} className={GHOST_BTN}>
            Template ▾
          </button>
          {menu && (
            <Popup onClose={() => setMenu(false)} className="bottom-full start-0 z-10 mb-1 w-64">
              {naming ? (
                <div className="flex items-center gap-1 p-1">
                  <input
                    autoFocus
                    value={name}
                    placeholder="Template name"
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        saveTemplate(tool, name, draft.color, st)
                        setName('')
                        setNaming(false)
                      }
                    }}
                    className={inputCls + ' min-w-0 flex-1'}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      saveTemplate(tool, name, draft.color, st)
                      setName('')
                      setNaming(false)
                    }}
                    className="rounded-md bg-[color:var(--c-accent)] px-2 py-1 text-xs text-[color:var(--c-on-accent)]"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <PopupItem onClick={() => setNaming(true)}>Save as…</PopupItem>
              )}
              <PopupDivider />
              {tpls.length === 0 && <PopupEmpty>No saved templates</PopupEmpty>}
              {tpls.map((t, i) => (
                <PopupItem
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    reorderTemplate(tool, Number(e.dataTransfer.getData('text/plain')), i)
                  }}
                  onClick={() => {
                    setDraft((d) => ({
                      ...d,
                      color: t.color,
                      style: { ...defaultStyleFor(tool), ...structuredClone(t.style) }
                    }))
                    setMenu(false)
                  }}
                  hint={
                    i < 9 ? (
                      <span className="rounded-md border border-[color:var(--c-border)] bg-[color:var(--c-hover2)] px-1.5 py-px text-[10px] font-medium text-[color:var(--c-fg)]">
                        {'Ctrl+' + (i + 1)}
                      </span>
                    ) : undefined
                  }
                  action={
                    <button
                      type="button"
                      title="Delete template"
                      onClick={() => deleteTemplate(t.id)}
                      className="cursor-pointer text-xs text-[color:var(--c-muted)] hover:text-[color:var(--c-down)]"
                    >
                      ✕
                    </button>
                  }
                >
                  <span className="min-w-0 truncate">{t.name}</span>
                </PopupItem>
              ))}
              <PopupDivider />
              <PopupItem
                onClick={() => {
                  setDraft((d) => ({ ...d, style: defaultStyleFor(tool) }))
                  setMenu(false)
                }}
              >
                Reset settings
              </PopupItem>
            </Popup>
          )}
        </div>
      }
      subtitle={
        <div className="flex gap-4">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={
                'border-b-2 pb-2 text-sm ' +
                (tab === t.id
                  ? 'border-[color:var(--c-strong)] text-[color:var(--c-strong)]'
                  : 'border-transparent text-[color:var(--c-muted)] hover:text-[color:var(--c-fg)]')
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {tab === 'style' && (
          <>
            {caps.levels && (
              <div className="flex flex-col gap-2">
                {levels.map((lv, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={lv.visible}
                      onChange={(e) => setLevel(i, { visible: e.target.checked })}
                      className="op-check"
                    />
                    <input
                      type="number"
                      step="0.001"
                      value={lv.value}
                      onChange={(e) => {
                        const v = Number(e.target.value)
                        if (Number.isFinite(v)) setLevel(i, { value: v })
                      }}
                      className={inputCls + ' w-24'}
                    />
                    <ColorPopover
                      dim={!lv.visible}
                      color={lv.color ?? draft.color}
                      onColor={(v) => setLevel(i, { color: v })}
                      width={lv.width ?? st.width}
                      onWidth={(v) => setLevel(i, { width: v })}
                      line={lineOf(lv.dash ?? st.dash, lv.dot ?? st.dot)}
                      onLine={(v) => setLevel(i, flagsOf(v))}
                    />
                  </div>
                ))}
              </div>
            )}
            {tool === 'fib' && (
              <Row label="Diagonal line">
                <ColorPopover
                  color={st.diagColor ?? COLOR.muted}
                  onColor={(v) => setStyle({ diagColor: v })}
                  width={st.diagWidth ?? 1}
                  onWidth={(v) => setStyle({ diagWidth: v })}
                  line={lineOf(st.diagDash ?? true, st.diagDot ?? false)}
                  onLine={(v) => {
                    const f = flagsOf(v)
                    setStyle({ diagDash: f.dash, diagDot: f.dot })
                  }}
                />
              </Row>
            )}
            {caps.line && tool !== 'dateprice' && (
              <Row label={tool === 'rect' ? 'Border' : caps.levels ? 'Base line' : 'Line'}>
                <ColorPopover
                  color={draft.color}
                  onColor={(v) => setDraft((d) => ({ ...d, color: v }))}
                  width={st.width}
                  onWidth={(v) => setStyle({ width: v })}
                  line={lineOf(st.dash, st.dot)}
                  onLine={(v) => setStyle(flagsOf(v))}
                />
              </Row>
            )}
            {caps.middle && (
              <Row label="Middle line">
                <Check checked={!!st.middle} onChange={(v) => setStyle({ middle: v })} />
                <ColorPopover
                  color={st.middleColor ?? draft.color}
                  onColor={(v) => setStyle({ middleColor: v })}
                  width={st.middleWidth ?? st.width}
                  onWidth={(v) => setStyle({ middleWidth: v })}
                  line={st.middleDash ? 'dashed' : 'solid'}
                  onLine={(v) => setStyle({ middleDash: v !== 'solid' })}
                />
              </Row>
            )}
            {caps.extend && (
              <Row label="Extend">
                <Dropdown
                  variant="bare"
                  value={(st.extend ?? 'none') as string}
                  onChange={(v) => setStyle({ extend: v as ExtendMode })}
                  className={inputCls + ' w-44'}
                  options={[
                    {
                      value: 'none',
                      label: tool === 'rect' ? "Don't extend" : "Don't extend lines"
                    },
                    {
                      value: 'left',
                      label: tool === 'rect' ? 'Extend left' : 'Extend left line'
                    },
                    {
                      value: 'right',
                      label: tool === 'rect' ? 'Extend right' : 'Extend right line'
                    },
                    { value: 'both', label: tool === 'rect' ? 'Extend both' : 'Extend lines' }
                  ]}
                />
              </Row>
            )}
            {caps.fill && tool !== 'dateprice' && (
              <Row label="Background">
                <Check checked={!!st.fill} onChange={(v) => setStyle({ fill: v })} />
                <ColorPopover
                  color={st.fillColor ?? draft.color}
                  onColor={(v) => setStyle({ fillColor: v })}
                  opacity={st.fillOpacity ?? 0.08}
                  onOpacity={(a) => setStyle({ fillOpacity: a })}
                />
              </Row>
            )}
            {tool === 'dateprice' && (
              <>
                <Row label="Line">
                  <ColorPopover
                    color={draft.color}
                    onColor={(v) => setDraft((d) => ({ ...d, color: v }))}
                    width={st.width}
                    onWidth={(v) => setStyle({ width: v })}
                    line={lineOf(st.dash, st.dot)}
                    onLine={(v) => setStyle(flagsOf(v))}
                  />
                </Row>
                <Row label="Border">
                  <Check checked={st.border !== false} onChange={(v) => setStyle({ border: v })} />
                  <ColorPopover
                    color={st.borderColor ?? COLOR.accent}
                    onColor={(v) => setStyle({ borderColor: v })}
                  />
                </Row>
                <Row label="Background">
                  <Check checked={st.fill !== false} onChange={(v) => setStyle({ fill: v })} />
                  <ColorPopover
                    color={st.fillColor ?? COLOR.accent}
                    onColor={(v) => setStyle({ fillColor: v })}
                    opacity={st.fillOpacity ?? 0.1}
                    onOpacity={(a) => setStyle({ fillOpacity: a })}
                  />
                </Row>
                <span className="mt-1 text-[11px] uppercase tracking-wide text-[color:var(--c-muted)]">
                  Info
                </span>
                <Row label="Stats">
                  <Dropdown
                    variant="bare"
                    value={(st.stats ?? 'both') as string}
                    onChange={(v) => setStyle({ stats: v as DrawingStyle['stats'] })}
                    className={inputCls + ' w-44'}
                    options={[
                      { value: 'both', label: 'Price range, bars range' },
                      { value: 'price', label: 'Price range' },
                      { value: 'bars', label: 'Bars range' }
                    ]}
                  />
                </Row>
                <Row label="Label">
                  <ColorPopover
                    color={st.labelColor ?? COLOR.white}
                    onColor={(v) => setStyle({ labelColor: v })}
                  />
                  <Dropdown
                    variant="bare"
                    value={st.fontSize ?? 12}
                    onChange={(v) => setStyle({ fontSize: v })}
                    options={FONT_SIZES.map((s) => ({ value: s, label: String(s) }))}
                    className={inputCls + ' w-16'}
                    menuWidth={64}
                  />
                </Row>
                <Row label="Label background">
                  <Check
                    checked={st.labelBg !== false}
                    onChange={(v) => setStyle({ labelBg: v })}
                  />
                  <ColorPopover
                    color={st.labelBgColor ?? COLOR.raised}
                    onColor={(v) => setStyle({ labelBgColor: v })}
                  />
                </Row>
              </>
            )}
            {!caps.line && !caps.fill && !caps.levels && (
              <p className="text-xs text-[color:var(--c-muted)]">No style options for this tool.</p>
            )}
          </>
        )}

        {tab === 'text' && caps.text && (
          <>
            <div className="flex items-center gap-2">
              <ColorPopover
                color={st.textColor ?? draft.color}
                onColor={(v) => setStyle({ textColor: v })}
              />
              <Dropdown
                variant="bare"
                value={st.fontSize ?? 13}
                onChange={(v) => setStyle({ fontSize: v })}
                options={FONT_SIZES.map((s) => ({ value: s, label: String(s) }))}
                className={inputCls + ' w-16'}
                menuWidth={64}
              />
              <button
                type="button"
                onClick={() => setStyle({ bold: !st.bold })}
                className={
                  'h-9 w-9 rounded-md border text-xs font-bold ' +
                  (st.bold
                    ? 'border-[color:var(--c-accent)] text-[color:var(--c-fg)]'
                    : 'border-[color:var(--c-border)] text-[color:var(--c-muted)] hover:border-[color:var(--c-border2)]')
                }
              >
                B
              </button>
              <button
                type="button"
                onClick={() => setStyle({ italic: !st.italic })}
                className={
                  'h-9 w-9 rounded-md border text-xs italic ' +
                  (st.italic
                    ? 'border-[color:var(--c-accent)] text-[color:var(--c-fg)]'
                    : 'border-[color:var(--c-border)] text-[color:var(--c-muted)] hover:border-[color:var(--c-border2)]')
                }
              >
                I
              </button>
            </div>
            <textarea
              rows={4}
              placeholder="Add text"
              value={draft.text ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
              className={inputCls + ' h-auto w-full resize-none py-2'}
            />
            {tool === 'rect' && (
              <Row label="Text alignment">
                <Dropdown
                  variant="bare"
                  value={(st.vAlign ?? 'middle') as string}
                  onChange={(v) => setStyle({ vAlign: v as DrawingStyle['vAlign'] })}
                  className={inputCls + ' w-24'}
                  options={[
                    { value: 'top', label: 'Top' },
                    { value: 'middle', label: 'Middle' },
                    { value: 'bottom', label: 'Bottom' }
                  ]}
                />
                <Dropdown
                  variant="bare"
                  value={(st.hAlign ?? 'center') as string}
                  onChange={(v) => setStyle({ hAlign: v as DrawingStyle['hAlign'] })}
                  className={inputCls + ' w-24'}
                  options={[
                    { value: 'left', label: 'Left' },
                    { value: 'center', label: 'Center' },
                    { value: 'right', label: 'Right' }
                  ]}
                />
              </Row>
            )}
          </>
        )}

        {tab === 'coords' && (
          <>
            {draft.points.map((p, i) => (
              <div key={i} className="flex flex-col gap-2">
                <span className="text-[11px] uppercase tracking-wide text-[color:var(--c-muted)]">
                  Point {i + 1}
                </span>
                {tool !== 'vline' && (
                  <Row label="Price">
                    <input
                      type="number"
                      step="any"
                      value={p.price}
                      onChange={(e) => {
                        const v = Number(e.target.value)
                        if (!Number.isFinite(v)) return
                        setDraft((d) => ({
                          ...d,
                          points: d.points.map((q, j) => (j === i ? { ...q, price: v } : q))
                        }))
                      }}
                      className={inputCls + ' w-40'}
                    />
                  </Row>
                )}
                {tool !== 'hline' && (
                  <Row label="Time">
                    <DateField
                      value={toLocal(p.time)}
                      onChange={(e) => {
                        const v = fromLocal(e)
                        if (!Number.isFinite(v)) return
                        setDraft((d) => ({
                          ...d,
                          points: d.points.map((q, j) => (j === i ? { ...q, time: v } : q))
                        }))
                      }}
                      className={inputCls}
                    />
                  </Row>
                )}
              </div>
            ))}
          </>
        )}

        {tab === 'visibility' && (
          <>
            <Check
              checked={draft.visible !== false}
              onChange={(v) => setDraft((d) => ({ ...d, visible: v }))}
              label="Show on chart"
            />
            <Check
              checked={!!draft.locked}
              onChange={(v) => setDraft((d) => ({ ...d, locked: v }))}
              label="Locked"
            />
          </>
        )}
      </div>
    </Modal>
  )
}

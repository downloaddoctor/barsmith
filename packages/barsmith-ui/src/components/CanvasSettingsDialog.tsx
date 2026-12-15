import { fieldCls, GHOST_BTN } from './Field'
import { revealTheme } from '../theme/themeReveal'

import { useState } from 'react'
import type { ReactNode } from 'react'
import { THEME_DEFAULTS, useStore } from '../state/store'
import {
  ACCENT_TEMPLATES,
  EDITOR_TEMPLATES,
  SYN_KEYS,
  SYN_LABELS,
  BUILT_IN,
  currentAccent,
  currentEditor,
  currentSurface
} from '../state/themeStyle'
import type { SynKey, Surface } from '../state/themeStyle'
import { FONT_TEMPLATES, EDITOR_FONTS } from '../state/themeStyle'
import { Dropdown } from './Dropdown'
import type { CanvasSettings } from '../state/store'
import { ColorPopover } from './ColorPopover'
import { TIMEZONES } from '../bars/timezones'
import { fireTestToasts } from './AlertToasts'
import { Icon } from './Icon'
import { Popup, PopupItem } from './Popup'
import { Modal } from './Modal'
import { gridFor } from '../state/persist'
import { PopupGallery, TestDialogButtons } from './ModalGallery'

const ALL_PAGES = ['Theme', 'Editor', 'Symbol', 'Scales', 'Canvas', 'Alerts', 'Testing'] as const
// the Testing page exists only with ?testing=true in the address
const TESTING = new URLSearchParams(window.location.search).get('testing') === 'true'
const PAGES = ALL_PAGES.filter((p) => TESTING || p !== 'Testing')
type Page = (typeof ALL_PAGES)[number]
const PRECISIONS = ['default', '0', '1', '2', '3', '4', '5', '6', '7', '8']

const label = 'text-sm text-[color:var(--c-fg)]'
const section =
  'mb-2 mt-5 border-b border-[color:var(--c-line)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--c-muted)]'
const numField = 'w-24 ' + fieldCls()
const selCls = 'w-48 max-md:w-40 ' + fieldCls()
const ghostBtn = GHOST_BTN

const ICONS: Record<Page, string> = {
  Symbol: 'candlestick-chart',
  Scales: 'ruler-dimension-line',
  Canvas: 'pen-line',
  Theme: 'palette',
  Editor: 'code-xml',
  Alerts: 'alarm-clock',
  Testing: 'flask-conical'
}

function Color({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <ColorPopover color={value} onColor={onChange} />
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <span className={label + ' w-44 shrink-0 max-md:w-auto max-md:min-w-0 max-md:shrink'}>
        {name}
      </span>
      <div className="flex items-center gap-3 max-md:ms-auto">{children}</div>
    </div>
  )
}

// Alerts page row: checkbox + label on the left, extras after it.
function CheckRow({
  name,
  checked,
  onChange,
  children
}: {
  name: string
  checked: boolean
  onChange: (v: boolean) => void
  children?: ReactNode
}) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="op-check"
        aria-label={name}
      />
      <span className={label}>{name}</span>
      {children}
    </div>
  )
}

// Settings modal: icon sidebar + page content, Template/Cancel/Ok footer
// (drafts apply on Ok).
export function CanvasSettingsDialog({
  panStep,
  onPanStep,
  panStepOptions
}: {
  panStep: number
  onPanStep: (n: number) => void
  panStepOptions: number[]
}) {
  const open = useStore((s) => s.canvasSettingsOpen)
  const saved = useStore((s) => s.canvasSettings)
  const [draft, setDraft] = useState<CanvasSettings | null>(null)
  const [panDraft, setPanDraft] = useState<number | null>(null)
  const [page, setPage] = useState<Page>('Theme')
  const [menu, setMenu] = useState(false)
  const keepSaved = useStore((s) => s.keepLeftEdge)
  const [keepDraft, setKeepDraft] = useState<boolean | null>(null)
  const theme = useStore((s) => s.theme)
  const accentStyle = useStore((s) => s.accentStyle)
  const editorStyle = useStore((s) => s.editorStyle)
  const fontId = useStore((s) => s.fontId)
  const editorFontId = useStore((s) => s.editorFontId)
  if (!open) return null
  const keepCur = keepDraft ?? keepSaved
  const cur = draft ?? saved
  const panCur = panDraft ?? panStep
  const set = (patch: Partial<CanvasSettings>) => setDraft({ ...cur, ...patch })
  const check = (k: keyof CanvasSettings) => (
    <input
      type="checkbox"
      checked={Boolean(cur[k])}
      onChange={(e) => set({ [k]: e.target.checked } as Partial<CanvasSettings>)}
      className="op-check"
    />
  )
  const close = () => {
    setDraft(null)
    setPanDraft(null)
    setKeepDraft(null)
    setMenu(false)
    setPage('Theme')
    useStore.getState().setCanvasSettingsOpen(false)
  }
  const num = (k: keyof CanvasSettings, min: number, max: number) => (
    <input
      type="number"
      min={min}
      max={max}
      value={Number(cur[k])}
      onChange={(e) => {
        const v = Number(e.target.value)
        if (Number.isFinite(v))
          set({ [k]: Math.min(max, Math.max(min, v)) } as Partial<CanvasSettings>)
      }}
      className={numField}
    />
  )

  return (
    <Modal
      title="Settings"
      onClose={close}
      width="w-[732px]"
      growOnly
      bodyClassName="flex p-0"
      footerLeft={
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenu((v) => !v)}
            className={'flex items-center gap-2 ' + GHOST_BTN}
          >
            Template
            <Icon name="chevron-down" size={14} />
          </button>
          {menu && (
            <Popup onClose={() => setMenu(false)} className="bottom-full start-0 mb-1 w-44">
              <PopupItem
                onClick={() => {
                  setDraft({ ...THEME_DEFAULTS[theme] })
                  setMenu(false)
                }}
              >
                Reset settings
              </PopupItem>
            </Popup>
          )}
        </div>
      }
      onCancel={close}
      onOk={() => {
        useStore.getState().setCanvasSettings(cur)
        onPanStep(panCur)
        useStore.getState().setKeepLeftEdge(keepCur)
        close()
      }}
    >
      <div className="flex min-h-[min(340px,70vh)] flex-1 max-md:min-w-0 max-md:flex-col">
        <nav className="flex w-[190px] shrink-0 flex-col gap-1 border-e border-[color:var(--c-line)] px-3 py-2 max-md:w-full max-md:flex-row max-md:overflow-x-auto max-md:border-b max-md:border-e-0 max-md:px-2 max-md:[scrollbar-width:none] max-md:[&_button]:shrink-0">
          {PAGES.map((n) => {
            const active = n === page
            return (
              <button
                key={n}
                type="button"
                onClick={() => setPage(n)}
                style={{ outline: 'none' }}
                className={
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-start text-sm outline-none transition-colors focus-visible:ring-1 focus-visible:ring-[color:var(--c-accent)] max-md:min-w-[4.5rem] max-md:flex-col max-md:justify-center max-md:gap-1 max-md:px-2 max-md:py-2 max-md:text-center max-md:text-[11px] max-md:leading-tight ' +
                  (active
                    ? 'bg-[color:var(--c-accent)]/15 font-semibold text-[color:var(--c-strong)]'
                    : 'text-[color:var(--c-fg2)] hover:bg-[color:var(--c-hover2)] hover:text-[color:var(--c-strong)]')
                }
              >
                <Icon name={ICONS[n]} size={18} strokeWidth={1.6} className="shrink-0" />
                <span className="whitespace-nowrap">{n}</span>
              </button>
            )
          })}
        </nav>
        <div className="min-h-0 flex-1 overflow-auto scroll-area px-6 pb-3 max-md:px-3">
          {page === 'Symbol' && (
            <>
              <div className={section + ' !mt-2'}>Candles</div>
              <Row name="Body">
                {check('bodyOn')}
                <Color value={cur.bodyUp} onChange={(v) => set({ bodyUp: v })} />
                <Color value={cur.bodyDown} onChange={(v) => set({ bodyDown: v })} />
              </Row>
              <Row name="Wick">
                {check('wickOn')}
                <Color value={cur.wickUp} onChange={(v) => set({ wickUp: v })} />
                <Color value={cur.wickDown} onChange={(v) => set({ wickDown: v })} />
              </Row>
              <div className={section}>Data modification</div>
              <Row name="Precision">
                <Dropdown
                  value={cur.precision}
                  onChange={(v) => set({ precision: v })}
                  options={PRECISIONS.map((p) => ({
                    value: p,
                    label: p === 'default' ? 'Default' : p + ' decimals'
                  }))}
                  className={selCls}
                  variant="bare"
                />
              </Row>
              <Row name="Timezone">
                <Dropdown
                  value={cur.timezone}
                  onChange={(v) => set({ timezone: v })}
                  options={TIMEZONES.map((t) => ({ value: t.id, label: t.label }))}
                  className={selCls}
                  variant="bare"
                  menuWidth={280}
                />
              </Row>
            </>
          )}
          {page === 'Alerts' && (
            <>
              <div className={section + ' !mt-2'}>Chart line visibility</div>
              <CheckRow
                name="Alert lines"
                checked={cur.alertLines}
                onChange={(v) => set({ alertLines: v })}
              >
                <Color value={cur.alertLinesColor} onChange={(v) => set({ alertLinesColor: v })} />
              </CheckRow>
              <CheckRow
                name="Only active alerts"
                checked={cur.alertsOnlyActive}
                onChange={(v) => set({ alertsOnlyActive: v })}
              />
              <div className={section}>Notifications</div>
              <CheckRow
                name="Alert volume"
                checked={cur.alertVolumeOn}
                onChange={(v) => set({ alertVolumeOn: v })}
              >
                <Icon
                  name="volume-2"
                  size={16}
                  strokeWidth={1.6}
                  className="ms-1 text-[color:var(--c-fg2)]"
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={cur.alertVolume}
                  disabled={!cur.alertVolumeOn}
                  onChange={(e) => set({ alertVolume: Number(e.target.value) })}
                  aria-label="Alert volume level"
                  className="op-range w-36"
                  style={{ '--fill': cur.alertVolume + '%' } as React.CSSProperties}
                />
              </CheckRow>
              <CheckRow
                name="Automatically hide toasts"
                checked={cur.toastAutoHide}
                onChange={(v) => set({ toastAutoHide: v })}
              >
                <span
                  title="Toast popups disappear on their own after 20 seconds"
                  className="flex h-4 w-4 cursor-help items-center justify-center rounded-full bg-[color:var(--c-border2)] text-[10px] font-bold text-[color:var(--c-strong)]"
                >
                  ?
                </span>
              </CheckRow>
            </>
          )}
          {page === 'Theme' && (
            <>
              <div className={section + ' !mt-2'}>Mode</div>
              <Row name="Appearance">
                {(['dark', 'light'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={(e) => {
                      const apply = () => {
                        setDraft(null)
                        useStore.getState().setTheme(t)
                      }
                      if (t === theme) apply()
                      else revealTheme(e.currentTarget, apply)
                    }}
                    className={
                      ghostBtn +
                      (theme === t
                        ? ' !border-[color:var(--c-accent)] text-[color:var(--c-strong)]'
                        : '')
                    }
                  >
                    {t === 'dark' ? 'Dark' : 'Light'}
                  </button>
                ))}
              </Row>
              <div className={section}>Accent and background templates</div>
              <div className="grid grid-cols-3 gap-2 max-md:grid-cols-2">
                {ACCENT_TEMPLATES.map((tp) => {
                  const on =
                    (tp.style === null && accentStyle === null) ||
                    (tp.style !== null && accentStyle?.accent === tp.style.accent)
                  const surf = tp.style?.[theme]
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={(e) => {
                        const apply = () => useStore.getState().setAccentStyle(tp.style)
                        if (on) apply()
                        else revealTheme(e.currentTarget, apply)
                      }}
                      className={
                        'flex items-center gap-2 rounded-md border px-3 py-2 text-start text-sm text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)] ' +
                        (on ? 'border-[color:var(--c-accent)]' : 'border-[color:var(--c-border)]')
                      }
                    >
                      <span
                        className="flex h-4 w-6 shrink-0 overflow-hidden rounded-sm border border-[color:var(--c-border2)]"
                        title={tp.name}
                      >
                        <span
                          className="h-full w-1/2"
                          style={{ background: surf?.bg ?? BUILT_IN[theme].bg }}
                        />
                        <span
                          className="h-full w-1/2"
                          style={{ background: tp.style?.accent ?? BUILT_IN[theme].accent }}
                        />
                      </span>
                      {tp.name}
                    </button>
                  )
                })}
              </div>
              <div className={section}>Custom accent and background</div>
              <Row name="Accent">
                <Color
                  value={accentStyle?.accent ?? currentAccent(theme).accent}
                  onChange={(v) => {
                    const b = accentStyle ?? currentAccent(theme)
                    useStore.getState().setAccentStyle({ ...b, accent: v.slice(0, 7) })
                  }}
                />
              </Row>
              {(
                [
                  ['bg', 'Background'],
                  ['raised', 'Raised surface'],
                  ['border', 'Border'],
                  ['hover', 'Hover']
                ] as [keyof Surface, string][]
              ).map(([k, name]) => (
                <Row key={k} name={name}>
                  <Color
                    value={(accentStyle?.[theme] ?? currentSurface())[k]}
                    onChange={(v) => {
                      const b = accentStyle ?? currentAccent(theme)
                      const s = { ...(b[theme] ?? currentSurface()), [k]: v.slice(0, 7) }
                      useStore.getState().setAccentStyle({ ...b, [theme]: s })
                    }}
                  />
                </Row>
              ))}
              <div className={section}>Font</div>
              <div className="grid grid-cols-2 gap-2 max-md:grid-cols-1">
                {FONT_TEMPLATES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => useStore.getState().setFont(f.id)}
                    className={
                      'flex flex-col rounded-md border px-3 py-2 text-start text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)] ' +
                      (fontId === f.id
                        ? 'border-[color:var(--c-accent)]'
                        : 'border-[color:var(--c-border)]')
                    }
                  >
                    <span
                      className="text-sm font-semibold"
                      style={{
                        fontFamily: f.family ? "'" + f.family + "', sans-serif" : 'system-ui'
                      }}
                    >
                      {f.name} 1234.56
                    </span>
                    <span className="text-[11px] text-[color:var(--c-fg2)]">{f.note}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {page === 'Editor' && (
            <>
              <div className={section + ' !mt-2'}>Editor font</div>
              <div className="grid grid-cols-2 gap-2 max-md:grid-cols-1">
                {EDITOR_FONTS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => useStore.getState().setEditorFont(f.id)}
                    className={
                      'flex flex-col rounded-md border px-3 py-2 text-start text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)] ' +
                      (editorFontId === f.id
                        ? 'border-[color:var(--c-accent)]'
                        : 'border-[color:var(--c-border)]')
                    }
                  >
                    <span
                      className="text-sm font-semibold"
                      style={{
                        fontFamily: f.family
                          ? "'" + f.family + "', monospace"
                          : 'ui-monospace, monospace'
                      }}
                    >
                      {f.name} =&gt; !=
                    </span>
                    <span className="text-[11px] text-[color:var(--c-fg2)]">{f.note}</span>
                  </button>
                ))}
              </div>
              <div className={section}>Editor templates</div>
              <div className="grid grid-cols-3 gap-2 max-md:grid-cols-2">
                {EDITOR_TEMPLATES.map((tp) => {
                  const on =
                    (tp.style === null && editorStyle === null) ||
                    (tp.style !== null && editorStyle?.kw === tp.style.kw)
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={(e) => {
                        const apply = () => useStore.getState().setEditorStyle(tp.style)
                        if (on) apply()
                        else revealTheme(e.currentTarget, apply)
                      }}
                      className={
                        'flex items-center gap-2 rounded-md border px-3 py-2 text-start text-sm text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)] ' +
                        (on ? 'border-[color:var(--c-accent)]' : 'border-[color:var(--c-border)]')
                      }
                    >
                      <span className="flex h-4 w-6 shrink-0 overflow-hidden rounded-sm">
                        {(['kw', 'str', 'fn'] as SynKey[]).map((k) => (
                          <span
                            key={k}
                            className="h-full w-1/3"
                            style={{
                              background: tp.style ? tp.style[k] : BUILT_IN[theme].syn[k]
                            }}
                          />
                        ))}
                      </span>
                      {tp.name}
                    </button>
                  )
                })}
              </div>
              <div className={section}>Custom editor colours</div>
              {SYN_KEYS.map((k: SynKey) => (
                <Row key={k} name={SYN_LABELS[k]}>
                  <Color
                    value={(editorStyle ?? currentEditor())[k]}
                    onChange={(v) => {
                      const b = editorStyle ?? currentEditor()
                      useStore.getState().setEditorStyle({ ...b, [k]: v.slice(0, 7) })
                    }}
                  />
                </Row>
              ))}
            </>
          )}
          {page === 'Testing' && (
            <>
              <div className={section + ' !mt-2'}>Test notifications</div>
              <Row name="Alert toast">
                <button type="button" onClick={() => fireTestToasts(1)} className={ghostBtn}>
                  Test toast
                </button>
                <button type="button" onClick={() => fireTestToasts(3)} className={ghostBtn}>
                  Test 3 toasts
                </button>
              </Row>
              <div className={section}>Test dialogs</div>
              <TestDialogButtons />
              <div className={section}>Popup list</div>
              <PopupGallery />
            </>
          )}
          {page === 'Canvas' && (
            <>
              <div className={section + ' !mt-2'}>Chart basic styles</div>
              <Row name="Background">
                <Color
                  value={cur.background}
                  onChange={(v) => set({ background: v, gridColor: gridFor(v) })}
                />
              </Row>
              <Row name="Vertical grid lines">
                {check('showGridX')}
                <Color value={cur.gridColor} onChange={(v) => set({ gridColor: v })} />
              </Row>
              <Row name="Horizontal grid lines">
                {check('showGridY')}
                <Color value={cur.gridColor} onChange={(v) => set({ gridColor: v })} />
              </Row>
              <Row name="Crosshair">
                <Color value={cur.crosshairColor} onChange={(v) => set({ crosshairColor: v })} />
              </Row>
              <div className={section}>Scales</div>
              <Row name="Text">
                <Color value={cur.textColor} onChange={(v) => set({ textColor: v })} />
                {num('textSize', 9, 20)}
              </Row>
              <div className={section}>Navigation</div>
              <Row name="Pan step">
                <Dropdown
                  value={panCur}
                  onChange={(v) => setPanDraft(v)}
                  options={panStepOptions.map((n) => ({ value: n, label: n + ' bars' }))}
                  className={numField}
                  variant="bare"
                />
              </Row>
              <div className={section}>Margins</div>
              <Row name="Top">
                {num('marginTop', 0, 50)}
                <span className={label}>%</span>
              </Row>
              <Row name="Bottom">
                {num('marginBottom', 0, 50)}
                <span className={label}>%</span>
              </Row>
              <Row name="Right">
                {num('marginRight', 0, 50)}
                <span className={label}>%</span>
              </Row>
            </>
          )}
          {page === 'Scales' && (
            <>
              <div className={section + ' !mt-2'}>Scales</div>
              <CheckRow
                name="Keep chart center position when changing interval"
                checked={keepCur}
                onChange={(v) => setKeepDraft(v)}
              />
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

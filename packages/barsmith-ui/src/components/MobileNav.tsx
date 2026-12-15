import { useState } from 'react'
import type { ReactNode } from 'react'
import type { ChartType } from '@barsmith/chart-engine'
import { Icon } from './Icon'
import { DataDialog, SymbolSearch } from './lazyDialogs'
import { LayoutMenu } from './LayoutMenu'
import { Wheel } from './Wheel'
import { fieldCls } from './Field'
import { useGrowOnly } from './useGrowOnly'
import { revealTheme } from '../theme/themeReveal'
import { SYNC_EVENT } from './SyncDialog'
import { SyncBadge } from './SyncBadge'
import { useSync } from '../sync/sync'
import { useWatchItems, watchKey } from '../workspace/watchlistStore'
import { instrumentLabel } from '@barsmith/data-adapters'
import { TOOL_GROUPS, TOOL_ICONS, TOOL_LABELS } from './toolMeta'
import { INTERVAL_LIST } from '../bars/intervals'
import { DEFAULT_SCRIPTS } from '../chart/indicatorScripts'
import { useShallow } from 'zustand/react/shallow'
import { INDICATOR_LABELS, useStore } from '../state/store'
import type { IndicatorType, ToolType } from '../state/store'

type Sheet = 'draw' | 'menu' | 'interval' | 'indicators' | 'type' | null

const INDICATOR_TYPES: IndicatorType[] = ['volume', 'sma', 'ema', 'rsi', 'macd', 'bollinger']
const CHART_TYPES: [ChartType, string][] = [
  ['candles', 'Candles'],
  ['hollow', 'Hollow candles'],
  ['bar', 'Bars'],
  ['line', 'Line']
]

export interface MobileNavProps {
  timeframe: number
  onTimeframe: (sec: number) => void
  chartType: ChartType
  onChartType: (t: ChartType) => void
  onAddIndicator: (type: IndicatorType) => void
  onReplayToggle: () => void
  onImportData: () => void
  symbolLabel: string
  symbolId: string
  datasets: string[]
  activeDataset: string | null
  onSelectDataset: (name: string) => void
  onDeleteDataset: (name: string) => void
  onOpenSymbol: (providerId: string, symbol: string) => void
  watchlistOpen: boolean
  alertsOpen: boolean
  journalOpen: boolean
  onToggleJournal: () => void
  accountsOpen: boolean
  objectsOpen: boolean
  consoleOpen: boolean
  strategyOpen: boolean
  mcpOpen: boolean
  orderOpen: boolean
  closePanels: () => void
  onToggleWatchlist: () => void
  onToggleAlerts: () => void
  onToggleAccounts: () => void
  onToggleObjects: () => void
  onToggleConsole: () => void
  onToggleStrategy: () => void
  onToggleMcp: () => void
}

function Card({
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

function Section({ children }: { children: ReactNode }) {
  return (
    <div className="px-1 pb-1.5 pt-4 text-[10px] font-semibold uppercase tracking-wide text-[color:var(--c-muted)] first:pt-1">
      {children}
    </div>
  )
}

function Row({ label, active, onClick }: { label: string; active?: boolean; onClick: () => void }) {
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

function SheetFrame({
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
      className="fixed inset-0 z-[60] flex items-end bg-[color:var(--c-scrim)]/50"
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

/** Phone navigation (below md): symbol strip, bottom tabs and the sheets that replace TopBar and both rails. */
export function MobileNav(p: MobileNavProps) {
  const [sheet, setSheet] = useState<Sheet>(null)
  const [search, setSearch] = useState(false)
  const [data, setData] = useState(false)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('Favorites')
  const [ivTab, setIvTab] = useState('Favorites')
  const [ivQuery, setIvQuery] = useState('')
  // picked fields only: this is also mounted (hidden) on laptop, so unrelated store changes must not re-render it
  const s = useStore(
    useShallow((st) => ({
      favTools: st.favTools,
      favIntervals: st.favIntervals,
      toggleFavInterval: st.toggleFavInterval,
      tool: st.tool,
      setTool: st.setTool,
      past: st.past,
      future: st.future,
      undo: st.undo,
      redo: st.redo,
      toggleFavTool: st.toggleFavTool,
      magnet: st.magnet,
      setMagnet: st.setMagnet,
      lockAll: st.lockAll,
      setLockAll: st.setLockAll,
      hideAll: st.hideAll,
      setHideAll: st.setHideAll,
      clearAll: st.clearAll,
      favBarHidden: st.favBarHidden,
      setFavBarHidden: st.setFavBarHidden,
      setCanvasSettingsOpen: st.setCanvasSettingsOpen,
      theme: st.theme,
      setTheme: st.setTheme,
      scripts: st.scripts,
      addScriptIndicator: st.addScriptIndicator
    }))
  )
  const syncHub = useSync((x) => x.hub)
  const syncLive = useSync((x) => x.sharing && x.links.length > 0)
  const close = () => setSheet(null)
  const run = (fn: () => void) => () => {
    close()
    fn()
  }
  const panel = (fn: () => void) =>
    run(() => {
      p.closePanels()
      fn()
    })
  // a panel card closes its panel when it is already open (closePanels + toggle would reopen it)
  const toggle = (on: boolean, fn: () => void) => (on ? run(p.closePanels) : panel(fn))
  const anyPanel =
    p.watchlistOpen ||
    p.alertsOpen ||
    p.journalOpen ||
    p.accountsOpen ||
    p.consoleOpen ||
    p.strategyOpen ||
    p.mcpOpen ||
    p.orderOpen

  // the open symbol and interval are always on their wheel, listed or not
  const watch = useWatchItems()
  const symbols = watch.map((w) => {
    const key = watchKey(w)
    return { key, label: key === p.symbolId ? p.symbolLabel : instrumentLabel(key) }
  })
  if (!symbols.some((x) => x.key === p.symbolId))
    symbols.unshift({ key: p.symbolId, label: p.symbolLabel })
  const intervals = INTERVAL_LIST.filter(
    (i) => i.sec === p.timeframe || s.favIntervals.includes(i.sec)
  ).map((i) => ({ key: String(i.sec), label: i.label }))
  const q = query.trim().toLowerCase()
  const tools = TOOL_GROUPS.flatMap((g) => g.tools.map((id) => ({ id, group: g.label }))).filter(
    ({ id, group }) => {
      if (q) return TOOL_LABELS[id].toLowerCase().includes(q)
      return tab === 'Favorites' ? s.favTools.includes(id) : group === tab
    }
  )
  const iq = ivQuery.trim().toLowerCase()
  const shownIntervals = INTERVAL_LIST.filter((i) => {
    if (iq) return i.label.startsWith(iq) || i.name.startsWith(iq)
    return ivTab === 'Favorites' ? s.favIntervals.includes(i.sec) : i.group === ivTab
  })
  const pickTool = (id: ToolType) => {
    s.setTool(s.tool === id ? 'cursor' : id)
    close()
  }

  const stripBtn =
    'flex h-10 min-w-10 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-sm font-semibold text-[color:var(--c-fg)] disabled:opacity-30'
  return (
    <div className="order-3 shrink-0 bg-[color:var(--c-bg)] md:hidden">
      <div className="relative z-[46] box-content flex h-11 items-center gap-1 border-t border-[color:var(--c-border)] px-1 pb-[env(safe-area-inset-bottom)]">
        <Wheel
          label="Watchlist symbol"
          className="min-w-0 flex-1"
          items={symbols}
          value={p.symbolId}
          onPick={(id) => {
            const item = watch.find((w) => watchKey(w) === id)
            if (item) p.onOpenSymbol(item.providerId, item.symbol)
          }}
          onTap={() => setSearch(true)}
        />
        <Wheel
          label="Favorite interval"
          className="w-12 shrink-0"
          items={intervals}
          value={String(p.timeframe)}
          onPick={(sec) => p.onTimeframe(Number(sec))}
          onTap={() => setSheet('interval')}
        />
        <button
          type="button"
          aria-label="Drawing tools"
          className={stripBtn}
          onClick={() => setSheet('draw')}
        >
          <Icon name="shapes" size={20} />
        </button>
        <div className="ms-auto flex shrink-0 items-center">
          <button
            type="button"
            aria-label="Menu"
            className={stripBtn + ' relative'}
            onClick={() => setSheet('menu')}
          >
            <Icon name="layout-grid" size={20} />
            <SyncBadge />
          </button>
          <button
            type="button"
            aria-label="Undo"
            className={stripBtn}
            disabled={s.past.length === 0}
            onClick={s.undo}
          >
            <Icon name="undo-2" size={20} />
          </button>
          <button
            type="button"
            aria-label="Redo"
            className={stripBtn}
            disabled={s.future.length === 0}
            onClick={s.redo}
          >
            <Icon name="redo-2" size={20} />
          </button>
        </div>
      </div>

      {sheet === 'draw' && (
        <SheetFrame title="Drawings" onClose={close} fixed>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search drawing tools"
            aria-label="Search drawing tools"
            className={fieldCls() + ' !h-10 w-full !text-base'}
          />
          <div className="no-scrollbar -mx-3 mt-3 flex gap-1.5 overflow-x-auto px-3">
            {['Favorites', ...TOOL_GROUPS.map((g) => g.label)].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setTab(name)}
                className={
                  'h-9 shrink-0 rounded-full border px-4 text-xs transition-colors ' +
                  (tab === name && !q
                    ? 'border-[color:var(--c-accent)] bg-[color:var(--c-accent)]/20 font-medium text-[color:var(--c-strong)]'
                    : 'border-[color:var(--c-border)] text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
                }
              >
                {name}
              </button>
            ))}
          </div>
          <Section>Tools</Section>
          {tools.length === 0 && (
            <p className="rounded-lg border border-dashed border-[color:var(--c-border)] px-3 py-6 text-center text-xs text-[color:var(--c-muted)]">
              {tab === 'Favorites' && !q ? 'Star a tool to pin it here' : 'No tools found'}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            {tools.map(({ id }) => (
              <div key={id} className="relative">
                <Card
                  icon={TOOL_ICONS[id]}
                  label={TOOL_LABELS[id]}
                  active={s.tool === id}
                  onClick={() => pickTool(id)}
                />
                <button
                  type="button"
                  aria-label={'Favorite ' + TOOL_LABELS[id]}
                  onClick={() => s.toggleFavTool(id)}
                  className="absolute end-0 top-0 flex h-9 w-9 items-center justify-center text-[color:var(--c-muted)]"
                >
                  <Icon
                    name="star"
                    size={14}
                    fill={s.favTools.includes(id) ? 'currentColor' : 'none'}
                    className={s.favTools.includes(id) ? 'text-[color:var(--c-fg)]' : ''}
                  />
                </button>
              </div>
            ))}
          </div>
          <Section>Options</Section>
          <div className="grid grid-cols-4 gap-2">
            <Card
              icon="magnet"
              label={'Magnet ' + s.magnet}
              active={s.magnet !== 'off'}
              onClick={() =>
                s.setMagnet(s.magnet === 'off' ? 'weak' : s.magnet === 'weak' ? 'strong' : 'off')
              }
            />
            <Card
              icon={s.lockAll ? 'lock' : 'unlock'}
              label="Lock all"
              active={s.lockAll}
              onClick={() => s.setLockAll(!s.lockAll)}
            />
            <Card
              icon={s.hideAll ? 'eye-off' : 'eye'}
              label="Hide all"
              active={s.hideAll}
              onClick={() => s.setHideAll(!s.hideAll)}
            />
            <Card icon="trash-2" label="Remove all" onClick={run(s.clearAll)} />
          </div>
          <label className="mt-3 flex min-h-11 items-center justify-between rounded-lg border border-[color:var(--c-border)] px-3 text-xs text-[color:var(--c-fg)]">
            Show favorites on chart
            <input
              type="checkbox"
              checked={!s.favBarHidden}
              onChange={() => s.setFavBarHidden(!s.favBarHidden)}
              className="op-check"
            />
          </label>
        </SheetFrame>
      )}

      {sheet === 'menu' && (
        <SheetFrame title="Menu" onClose={close}>
          <Section>Views</Section>
          <div className="grid grid-cols-4 gap-2">
            <Card
              icon="bar-chart-3"
              label="Chart"
              active={!anyPanel}
              onClick={run(p.closePanels)}
            />
            <Card
              icon="list"
              label="Watchlist"
              active={p.watchlistOpen}
              onClick={toggle(p.watchlistOpen, p.onToggleWatchlist)}
            />
            <Card
              icon="bell"
              label="Alerts"
              active={p.alertsOpen}
              onClick={toggle(p.alertsOpen, p.onToggleAlerts)}
            />
            <Card
              icon="arrow-left-right"
              label="Accounts"
              active={p.accountsOpen}
              onClick={toggle(p.accountsOpen, p.onToggleAccounts)}
            />
          </div>
          <Section>Chart</Section>
          <div className="grid grid-cols-3 gap-2">
            <Card icon="trending-up" label="Indicators" onClick={() => setSheet('indicators')} />
            <Card icon="bar-chart-3" label="Chart type" onClick={() => setSheet('type')} />
            <Card icon="step-back" label="Bar replay" onClick={panel(p.onReplayToggle)} />
          </div>
          <Section>Panels</Section>
          <div className="grid grid-cols-3 gap-2">
            <Card
              icon="panel-right"
              label="Object tree"
              active={p.objectsOpen}
              onClick={toggle(p.objectsOpen, p.onToggleObjects)}
            />
            <Card
              icon="trending-up"
              label="Strategy"
              active={p.strategyOpen}
              onClick={toggle(p.strategyOpen, p.onToggleStrategy)}
            />
            <Card
              icon="terminal"
              label="Script editor"
              active={p.consoleOpen}
              onClick={toggle(p.consoleOpen, p.onToggleConsole)}
            />
            <Card
              icon="notebook-pen"
              label="Journal"
              active={p.journalOpen}
              onClick={toggle(p.journalOpen, p.onToggleJournal)}
            />
            <Card
              icon="zap"
              label="MCP"
              active={p.mcpOpen}
              onClick={toggle(p.mcpOpen, p.onToggleMcp)}
            />
            <Card icon="folder-open" label="Data" onClick={run(() => setData(true))} />
            {syncHub && (
              <div className="relative">
                <Card
                  icon="monitor-smartphone"
                  label="Sync devices"
                  active={syncLive}
                  onClick={run(() => window.dispatchEvent(new Event(SYNC_EVENT)))}
                />
                <SyncBadge />
              </div>
            )}
          </div>
          <Section>Layout</Section>
          <LayoutMenu block />
          <Section>Options</Section>
          <button
            type="button"
            onClick={run(() => s.setCanvasSettingsOpen(true))}
            className="flex min-h-11 w-full items-center justify-between rounded-lg border border-[color:var(--c-border)] px-3 text-xs text-[color:var(--c-fg)]"
          >
            Chart settings
            <Icon name="settings" size={16} />
          </button>
          <label className="mt-2 flex min-h-11 items-center justify-between rounded-lg border border-[color:var(--c-border)] px-3 text-xs text-[color:var(--c-fg)]">
            Dark theme
            <input
              type="checkbox"
              checked={s.theme === 'dark'}
              onChange={(e) =>
                revealTheme(e.currentTarget, () =>
                  s.setTheme(s.theme === 'dark' ? 'light' : 'dark')
                )
              }
              className="op-check"
            />
          </label>
        </SheetFrame>
      )}

      {sheet === 'interval' && (
        <SheetFrame title="Interval" onClose={close} fixed>
          <input
            value={ivQuery}
            onChange={(e) => setIvQuery(e.target.value)}
            placeholder="Search intervals"
            aria-label="Search intervals"
            className={fieldCls() + ' !h-10 w-full !text-base'}
          />
          <div className="no-scrollbar -mx-3 mt-3 flex gap-1.5 overflow-x-auto px-3">
            {['Favorites', 'Minutes', 'Hours', 'Days'].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setIvTab(name)}
                className={
                  'h-9 shrink-0 rounded-full border px-4 text-xs transition-colors ' +
                  (ivTab === name && !iq
                    ? 'border-[color:var(--c-accent)] bg-[color:var(--c-accent)]/20 font-medium text-[color:var(--c-strong)]'
                    : 'border-[color:var(--c-border)] text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
                }
              >
                {name}
              </button>
            ))}
          </div>
          <Section>Intervals</Section>
          {shownIntervals.length === 0 && (
            <p className="rounded-lg border border-dashed border-[color:var(--c-border)] px-3 py-6 text-center text-xs text-[color:var(--c-muted)]">
              {ivTab === 'Favorites' && !iq
                ? 'Star an interval to pin it here'
                : 'No intervals found'}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            {shownIntervals.map((i) => {
              const fav = s.favIntervals.includes(i.sec)
              return (
                <div key={i.sec} className="relative">
                  <button
                    type="button"
                    onClick={run(() => p.onTimeframe(i.sec))}
                    className={
                      'flex min-h-[4.5rem] w-full flex-col items-center justify-center gap-1 rounded-lg border px-1 transition-colors ' +
                      (p.timeframe === i.sec
                        ? 'border-[color:var(--c-accent)] bg-[color:var(--c-accent)]/15 text-[color:var(--c-strong)]'
                        : 'border-[color:var(--c-border)] bg-[color:var(--c-bg)] text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
                    }
                  >
                    <span className="text-lg font-semibold">{i.label}</span>
                    <span className="text-[11px] text-[color:var(--c-muted)]">{i.name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={'Favorite ' + i.name}
                    onClick={() => s.toggleFavInterval(i.sec)}
                    className="absolute end-0 top-0 flex h-9 w-9 items-center justify-center text-[color:var(--c-muted)]"
                  >
                    <Icon
                      name="star"
                      size={14}
                      fill={fav ? 'currentColor' : 'none'}
                      className={fav ? 'text-[color:var(--c-fg)]' : ''}
                    />
                  </button>
                </div>
              )
            })}
          </div>
        </SheetFrame>
      )}

      {sheet === 'indicators' && (
        <SheetFrame title="Indicators" onClose={close}>
          {INDICATOR_TYPES.map((t) => (
            <Row
              key={t}
              label={INDICATOR_LABELS[t]}
              onClick={run(() => {
                const d = DEFAULT_SCRIPTS[t]
                if (d) s.addScriptIndicator(d.title, d.source, {})
                else p.onAddIndicator(t)
              })}
            />
          ))}
          {s.scripts
            .filter((d) => !Object.values(DEFAULT_SCRIPTS).some((x) => x.source === d.source))
            .map((d) => (
              <Row
                key={d.id}
                label={d.title}
                onClick={run(() => s.addScriptIndicator(d.title, d.source, {}, d.id))}
              />
            ))}
        </SheetFrame>
      )}

      {sheet === 'type' && (
        <SheetFrame title="Chart type" onClose={close}>
          {CHART_TYPES.map(([t, label]) => (
            <Row
              key={t}
              label={label}
              active={p.chartType === t}
              onClick={run(() => p.onChartType(t))}
            />
          ))}
        </SheetFrame>
      )}

      {search && <SymbolSearch onPick={p.onOpenSymbol} onClose={() => setSearch(false)} />}
      {data && (
        <DataDialog
          datasets={p.datasets}
          active={p.activeDataset}
          onSelect={p.onSelectDataset}
          onDelete={p.onDeleteDataset}
          onImport={p.onImportData}
          onClose={() => setData(false)}
        />
      )}
    </div>
  )
}

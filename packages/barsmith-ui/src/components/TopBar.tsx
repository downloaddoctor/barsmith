import { memo, useEffect, useState } from 'react'
import type { ChartType } from '@barsmith/chart-engine'
import { Icon } from './Icon'
import { DataDialog, SymbolSearch } from './lazyDialogs'
import { Popup, PopupDivider, PopupItem, PopupSection } from './Popup'
import { LayoutMenu } from './LayoutMenu'
import { TradeMenu } from './TradeMenu'
import { INTEGRATIONS_EVENT } from './AccountPanel'
import { IntervalDialog } from './IntervalDialog'
import { INTERVAL_LIST } from '../bars/intervals'
import { DEFAULT_SCRIPTS } from '../chart/indicatorScripts'
import { INDICATOR_LABELS, useStore } from '../state/store'
import type { IndicatorType } from '../state/store'

const INDICATOR_TYPES: IndicatorType[] = ['volume', 'sma', 'ema', 'rsi', 'macd', 'bollinger']

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  candles: 'Candles',
  hollow: 'Hollow candles',
  bar: 'Bars',
  line: 'Line'
}

interface TopBarProps {
  timeframe: number
  onTimeframe: (sec: number) => void
  chartType: ChartType
  onChartType: (t: ChartType) => void
  onAddIndicator: (type: IndicatorType) => void
  onReplayToggle: () => void
  onImportData: () => void
  symbolLabel: string
  datasets: string[]
  activeDataset: string | null
  onSelectDataset: (name: string) => void
  onDeleteDataset: (name: string) => void
  onOpenSymbol: (providerId: string, symbol: string) => void
}

export const TopBar = memo(TopBarImpl)

function TopBarImpl({
  timeframe,
  onTimeframe,
  chartType,
  onChartType,
  onAddIndicator,
  onReplayToggle,
  onImportData,
  symbolLabel,
  datasets,
  activeDataset,
  onSelectDataset,
  onDeleteDataset,
  onOpenSymbol
}: TopBarProps) {
  const [dsOpen, setDsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchSeed, setSearchSeed] = useState('')
  const [intervalSeed, setIntervalSeed] = useState<string | null>(null)
  // 'Add broker' in the accounts panel and the expired-session popup open Integrations
  useEffect(() => {
    const open = () => setDsOpen(true)
    window.addEventListener(INTEGRATIONS_EVENT, open)
    return () => window.removeEventListener(INTEGRATIONS_EVENT, open)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        searchOpen ||
        intervalSeed !== null ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.key.length !== 1
      )
        return
      const t = e.target as HTMLElement | null
      if (
        t &&
        t.closest('input, textarea, select, button, [contenteditable="true"], [role="dialog"]')
      )
        return
      if (!/^[a-z0-9]$/i.test(e.key)) return
      if (useStore.getState().replay.active) return
      e.preventDefault()
      // a digit changes the interval, a letter searches symbols
      if (/^\d$/.test(e.key)) {
        setIntervalSeed(e.key)
        return
      }
      setSearchSeed(e.key.toUpperCase())
      setSearchOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen, intervalSeed])
  const replay = useStore((s) => s.replay)
  const [menuOpen, setMenuOpen] = useState(false)
  const [indicatorsOpen, setIndicatorsOpen] = useState(false)
  const [intervalsOpen, setIntervalsOpen] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const favIntervals = useStore((s) => s.favIntervals)
  const toggleFavInterval = useStore((s) => s.toggleFavInterval)
  const tabSecs = favIntervals.includes(timeframe)
    ? favIntervals
    : [...favIntervals, timeframe].sort((a, b) => a - b)
  const tabs = INTERVAL_LIST.filter((i) => tabSecs.includes(i.sec))
  const library = useStore((s) => s.scripts)
  const sessions = useStore((s) => s.scriptIndicators)
  const stockSources = new Set(Object.values(DEFAULT_SCRIPTS).map((d) => d.source))
  const myScripts = library.filter((d) => !stockSources.has(d.source))
  const addScript = useStore((s) => s.addScriptIndicator)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)

  const closeMenus = () => {
    setMenuOpen(false)
    setIndicatorsOpen(false)
    setIntervalsOpen(false)
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    } else {
      void document.documentElement.requestFullscreen().catch(() => {})
    }
  }

  const iconBtn =
    'rounded-md p-1.5 hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)] disabled:opacity-30'

  return (
    <header className="flex h-10 shrink-0 items-center gap-1 border-b border-[color:var(--c-border)] bg-[color:var(--c-bg)] max-md:overflow-x-auto max-md:[&>*]:shrink-0 max-md:[&_button]:min-h-10 max-md:[&_button]:min-w-10">
      <div className="flex h-full w-11 shrink-0 items-center justify-center border-e border-[color:var(--c-border)]">
        <svg viewBox="0 0 512 512" role="img" aria-label="Barsmith" className="h-7 w-7">
          <rect width="512" height="512" rx="112" fill="var(--c-bg)" />
          <g
            fill="none"
            stroke="var(--c-accent)"
            strokeWidth="48"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M104 372L206 262L284 316L404 160" />
            <path d="M310 150L410 150L410 250" />
          </g>
        </svg>
      </div>
      <div className="flex items-center gap-1">
        <div className="relative">
          <button
            type="button"
            title="Search symbols (stocks, crypto, ETFs)"
            onClick={() => {
              setSearchSeed('')
              setSearchOpen((v) => !v)
            }}
            className="flex items-center gap-1.5 rounded-full bg-[color:var(--c-raised)] px-3 py-1 text-xs font-semibold text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]"
          >
            <Icon name="search" size={14} />
            {symbolLabel}
          </button>
          {searchOpen && (
            <SymbolSearch
              initial={searchSeed}
              onPick={onOpenSymbol}
              onClose={() => setSearchOpen(false)}
            />
          )}
          {intervalSeed !== null && (
            <IntervalDialog
              seed={intervalSeed}
              current={timeframe}
              onApply={onTimeframe}
              onClose={() => setIntervalSeed(null)}
            />
          )}
        </div>
        <div className="relative">
          <button
            type="button"
            title="Data (datasets, providers, import)"
            onClick={() => setDsOpen((v) => !v)}
            className={iconBtn}
          >
            <Icon name="folder-open" size={20} />
          </button>
          {dsOpen && (
            <DataDialog
              datasets={datasets}
              active={activeDataset}
              onSelect={onSelectDataset}
              onDelete={onDeleteDataset}
              onImport={onImportData}
              onClose={() => setDsOpen(false)}
            />
          )}
        </div>
      </div>

      <div className="mx-1 h-5 w-px bg-[color:var(--c-border)]" />

      {/* Timeframe tabs */}
      <div className="flex items-center gap-0.5">
        {tabs.map((tf) => (
          <button
            key={tf.label}
            type="button"
            onClick={() => onTimeframe(tf.sec)}
            className={
              'rounded-md px-2 py-1 text-xs font-medium transition-colors ' +
              (timeframe === tf.sec
                ? 'bg-[color:var(--c-raised)] text-[color:var(--c-strong)]'
                : 'text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
            }
          >
            {tf.label}
          </button>
        ))}
        <div className="relative">
          <button
            type="button"
            title="Chart interval"
            onClick={() => {
              setIntervalsOpen((v) => !v)
              setMenuOpen(false)
              setIndicatorsOpen(false)
            }}
            className={
              iconBtn +
              ' cursor-pointer' +
              (intervalsOpen ? ' bg-[color:var(--c-border)] text-[color:var(--c-fg)]' : '')
            }
          >
            <Icon name="plus" rail />
          </button>
          {intervalsOpen && (
            <>
              <Popup
                onClose={closeMenus}
                className="start-0 top-full z-[var(--z-menu)] mt-1 max-h-[70vh] w-52"
              >
                {(['Minutes', 'Hours', 'Days'] as const).map((g) => (
                  <div key={g}>
                    <PopupSection
                      collapsed={collapsedGroups[g]}
                      onToggle={() => setCollapsedGroups((c) => ({ ...c, [g]: !c[g] }))}
                    >
                      {g}
                    </PopupSection>
                    {!collapsedGroups[g] &&
                      INTERVAL_LIST.filter((i) => i.group === g).map((i) => (
                        <PopupItem
                          key={i.sec}
                          active={timeframe === i.sec}
                          onClick={() => {
                            onTimeframe(i.sec)
                            closeMenus()
                          }}
                          action={
                            <button
                              type="button"
                              title={
                                favIntervals.includes(i.sec)
                                  ? 'Remove from favorites'
                                  : 'Add to favorites'
                              }
                              onClick={() => toggleFavInterval(i.sec)}
                              className={
                                'cursor-pointer ' +
                                (favIntervals.includes(i.sec)
                                  ? 'text-[color:var(--c-fg)]'
                                  : 'invisible text-[color:var(--c-muted)] hover:text-[color:var(--c-strong)] group-hover:visible max-md:visible')
                              }
                            >
                              <Icon
                                name="star"
                                size={14}
                                fill={favIntervals.includes(i.sec) ? 'currentColor' : 'none'}
                              />
                            </button>
                          }
                        >
                          {i.name}
                        </PopupItem>
                      ))}
                  </div>
                ))}
              </Popup>
            </>
          )}
        </div>
      </div>

      <div className="mx-1 h-5 w-px bg-[color:var(--c-border)]" />

      {/* Chart type menu */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setMenuOpen((v) => !v)
            setIndicatorsOpen(false)
          }}
          className={
            'flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)] ' +
            (menuOpen ? 'bg-[color:var(--c-border)]' : '')
          }
        >
          <Icon name="bar-chart-3" rail />
          {CHART_TYPE_LABELS[chartType]}
          <Icon name="chevron-down" rail="xs" />
        </button>
        {menuOpen && (
          <Popup onClose={closeMenus} className="start-0 top-full z-[var(--z-menu)] mt-1 w-40">
            {(Object.keys(CHART_TYPE_LABELS) as ChartType[]).map((t) => (
              <PopupItem
                key={t}
                active={chartType === t}
                onClick={() => {
                  onChartType(t)
                  closeMenus()
                }}
              >
                {CHART_TYPE_LABELS[t]}
              </PopupItem>
            ))}
          </Popup>
        )}
      </div>

      <div className="mx-1 h-5 w-px bg-[color:var(--c-border)]" />

      {/* Indicators dropdown: click to add (the same indicator or script can be added many times) */}
      <div className="relative">
        <button
          type="button"
          title="Indicators"
          onClick={() => {
            setIndicatorsOpen((v) => !v)
            setMenuOpen(false)
          }}
          className={
            iconBtn + (indicatorsOpen ? ' bg-[color:var(--c-border)] text-[color:var(--c-fg)]' : '')
          }
        >
          <Icon name="trending-up" rail />
        </button>
        {indicatorsOpen && (
          <Popup onClose={closeMenus} className="start-0 top-full z-[var(--z-menu)] mt-1 w-56">
            <PopupSection>Indicators</PopupSection>
            {INDICATOR_TYPES.map((t) => (
              <PopupItem
                key={t}
                onClick={() => {
                  const d = DEFAULT_SCRIPTS[t]
                  if (d) addScript(d.title, d.source, {})
                  else onAddIndicator(t)
                  closeMenus()
                }}
              >
                {INDICATOR_LABELS[t]}
              </PopupItem>
            ))}
            {myScripts.length > 0 && (
              <>
                <PopupDivider />
                <PopupSection>My scripts</PopupSection>
                <div className="max-h-48 overflow-auto">
                  {myScripts.map((d) => {
                    const n = sessions.filter((i) => i.scriptId === d.id).length
                    return (
                      <PopupItem
                        key={d.id}
                        title="Add to chart"
                        onClick={() => {
                          addScript(d.title, d.source, {}, d.id)
                          closeMenus()
                        }}
                        hint={n > 0 ? n + ' on chart' : undefined}
                      >
                        <span className="min-w-0 truncate">{d.title}</span>
                      </PopupItem>
                    )
                  })}
                </div>
              </>
            )}
          </Popup>
        )}
      </div>

      <div className="mx-1 h-5 w-px bg-[color:var(--c-border)]" />

      {/* Undo / redo / auto-fit */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title="Undo drawing [Ctrl + Z]"
          onClick={undo}
          disabled={!canUndo}
          className={iconBtn}
        >
          <Icon name="undo-2" rail />
        </button>
        <button
          type="button"
          title="Redo drawing [Ctrl + Y]"
          onClick={redo}
          disabled={!canRedo}
          className={iconBtn}
        >
          <Icon name="redo-2" rail />
        </button>
      </div>

      <div className="mx-1 h-5 w-px bg-[color:var(--c-border)]" />

      {/* Replay (M2.5) */}
      <button
        type="button"
        title="Bar replay"
        onClick={onReplayToggle}
        className={
          'flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ' +
          (replay.active || replay.picking
            ? 'bg-[color:var(--c-raised)] text-[color:var(--c-strong)]'
            : 'text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
        }
      >
        <Icon name="step-back" rail />
        Replay
      </button>

      <div className="ms-auto flex h-full items-center gap-0.5">
        <TradeMenu onIntegrations={() => setDsOpen(true)} />
        <LayoutMenu />
        <div className="ms-1 flex h-full w-11 shrink-0 items-center justify-center border-s border-[color:var(--c-border)]">
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Fullscreen [Shift + F]"
            className={iconBtn}
          >
            <Icon name="maximize-2" rail />
          </button>
        </div>
      </div>
    </header>
  )
}

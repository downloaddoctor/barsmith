import { ProxyGate } from './components/ProxySetup'
import { SessionGate } from './components/SessionGate'
import { GlobalTooltip } from './components/Tooltip'
import { Splash } from './components/Splash'
import { useLayouts } from './chart/layoutManager'
import { Fragment, Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentProps, MutableRefObject, RefObject } from 'react'
import type { Bar, ChartType, Viewport } from '@barsmith/chart-engine'
import {
  createGapCloser,
  instrumentId,
  instrumentLabel,
  parseInstrument
} from '@barsmith/data-adapters'
import {
  ImportDialog,
  InputsDialog,
  ObjectsPanel,
  AlertsPanel,
  JournalPanel,
  McpPanel,
  StrategyPanel,
  ConsolePanel
} from './components/lazyPanels'
import { setViewportPadding, setPricePrecision, setTimezoneOffset } from '@barsmith/chart-engine'
import { tzOffsetMinutes } from './bars/timezones'
import {
  AlertEditDialog,
  CanvasSettingsDialog,
  DrawingSettings,
  IndicatorSettings
} from './components/lazyDialogs'
import { ReplayPicker } from './components/lazyViews'
import { ReplayBar as ReplayBarRaw } from './components/lazyViews'
import { LabelNav as LabelNavRaw } from './components/lazyViews'
import type { NavKind } from './components/LabelNav'
import { DEFAULT_CHART_ID as CHART_ID } from './state/chartId'
import { ScriptIndicatorRunners as ScriptIndicatorRunnersRaw } from './components/ScriptIndicatorRunners'
import { scriptIndicatorOverlays, lowerBound } from './script/scriptIndicatorOverlays'
import { scriptPlotOverlays } from './chart/overlayCache'
import { replayStep } from './chart/replayFeed'
import { useStore } from './state/store'
import { OrdersOverlay as OrdersOverlayRaw } from './components/lazyViews'
import { ChartNotes as ChartNotesRaw } from './components/lazyViews'
import { SyncDialog } from './components/lazyViews'
import { OrdersDialog } from './components/lazyViews'
import { AccountPanel as AccountPanelRaw } from './components/lazyViews'
import { useSidePanels } from './components/useSidePanels'
import { useDatasets } from './components/useDatasets'
import { useOlderHistory, HISTORY_MAX_BARS } from './components/useOlderHistory'
import { useLiveFeed } from './components/useLiveFeed'
import { useSymInfo } from './components/useSymInfo'
import { useAxisTicks } from './components/useAxisTicks'
import { symKey } from './trading/orders'
import { computeIndicatorOverlays } from './script/indicators'
import { TopBar as TopBarRaw } from './components/TopBar'
import { Toolbar as ToolbarRaw } from './components/Toolbar'
import { ChartCanvas as ChartCanvasRaw } from './components/ChartCanvas'
import { DrawingOverlay as DrawingOverlayRaw } from './components/DrawingOverlay'
import { ChartLegend as ChartLegendRaw } from './components/ChartLegend'
import { AxisBar as AxisBarRaw } from './components/AxisBar'
import { PriceTags as PriceTagsRaw } from './components/PriceTags'
import { CrosshairPriceLabel, CrosshairTimeLabel } from './components/CrosshairLabels'
import { ReplayCutLabel } from './components/ReplayCutLabel'
import {
  AlertPriceLabels,
  PriceAlertLines as PriceAlertLinesRaw
} from './components/PriceAlertLines'
import { TradeLines as TradeLinesRaw } from './components/lazyViews'
import { CrosshairMenu as CrosshairMenuRaw, openPriceMenu } from './components/CrosshairMenu'
import { MobileNav as MobileNavRaw } from './components/lazyViews'
import { TradeWidget as TradeWidgetRaw } from './components/lazyViews'
import { usePriceAlerts } from './alerts/priceAlerts'
import { setChartPrice } from './trading/chartPrice'
import { useWatchAlerts } from './alerts/watchAlerts'
import { setCrosshair } from './chart/crosshairStore'
import { BgColorOverlay as BgColorOverlayRaw } from './components/BgColorOverlay'
import { HostScene as HostSceneRaw } from './components/HostScene'
import { SceneRegionEl } from './components/SceneCanvas'
import { PriceTicks as PriceTicksRaw, TimeTicks as TimeTicksRaw } from './components/AxisTicks'
import { FillOverlay as FillOverlayRaw } from './components/FillOverlay'
import { AlertOverlay as AlertOverlayRaw } from './components/AlertOverlay'
import { AlertToasts as AlertToastsRaw } from './components/AlertToasts'
import { ShapeOverlay as ShapeOverlayRaw } from './components/ShapeOverlay'
import { TradeOverlay as TradeOverlayRaw } from './components/TradeOverlay'
import { DrawObjectsOverlay as DrawObjectsOverlayRaw } from './components/DrawObjectsOverlay'
import { TableOverlay as TableOverlayRaw } from './components/TableOverlay'
import { SubPane } from './components/SubPane'
import { Watchlist as WatchlistRaw } from './components/lazyViews'
import { bootstrap } from './bars/remoteData'
import { startTestLab, type LabView } from './dev/testLab'
import type { Boot, Remote } from './bars/remoteData'
import { FloatingToolbar as FloatingToolbarRaw } from './components/lazyViews'
import { RightRail as RightRailRaw } from './components/RightRail'
import { Shortcuts as ShortcutsRaw } from './components/lazyViews'
import { intervalLabel, loadTimeframe, saveTimeframe } from './bars/intervals'
import { Icon } from './components/Icon'
import { HistoryEndMarker } from './components/HistoryEndMarker'
import { SeamMarker } from './components/SeamMarker'
import * as nav from './script/navSources'
import { useKeyboardPan } from './chart/useKeyboardPan'
import { useViewportGlide } from './chart/useViewportGlide'
import { setViewport, useViewport, viewportRef } from './chart/viewportStore'
import { useLiveFollow } from './chart/useLiveFollow'
import { useWatchlistKeys } from './components/useWatchlistKeys'
import { useOrderNav } from './components/useOrderNav'
import { useNavSources } from './components/useNavSources'
import { useReplayClock } from './chart/useReplayClock'
import { useChartBars } from './chart/useChartBars'
import { useSplitBars } from './components/useSplitBars'
import { useScriptWindow } from './components/useScriptWindow'
import { profEnd, profStart, withProf } from './dev/prof'
import { local } from './data'
import { useViewportControl } from './components/useViewportControl'
import { useInitViewport } from './components/useInitViewport'
import { useChartJumps } from './components/useChartJumps'
import type { IntervalSwitch } from './components/useInitViewport'

// SubPane re-renders only when its own props change, so unrelated store updates skip it.
const MemoSubPane = withProf('SubPane', memo(SubPane))

// Not part of the canvas: a live tick changes the bars, not their props, so they skip those renders.
const ReplayBar = memo(ReplayBarRaw)
const AccountPanel = memo(AccountPanelRaw)
const PriceAlertLines = memo(PriceAlertLinesRaw)
const TradeLines = memo(TradeLinesRaw)
const CrosshairMenu = memo(CrosshairMenuRaw)
const TradeWidget = memo(TradeWidgetRaw)
const FloatingToolbar = memo(FloatingToolbarRaw)

// Bench only (?bench=1): per-component render time, reported in the bench result as 'prof'.
const ChartCanvas = withProf('ChartCanvas', ChartCanvasRaw)
const AxisBar = withProf('AxisBar', AxisBarRaw)
const PriceTicks = withProf('PriceTicks', PriceTicksRaw)
const TimeTicks = withProf('TimeTicks', TimeTicksRaw)
const TopBar = withProf('TopBar', TopBarRaw)
const Toolbar = withProf('Toolbar', memo(ToolbarRaw))
const Watchlist = withProf('Watchlist', WatchlistRaw)
const DrawingOverlay = withProf('DrawingOverlay', DrawingOverlayRaw)
const ChartLegend = withProf('ChartLegend', ChartLegendRaw)
const PriceTags = withProf('PriceTags', PriceTagsRaw)
const BgColorOverlay = withProf('BgColorOverlay', BgColorOverlayRaw)
const FillOverlay = withProf('FillOverlay', FillOverlayRaw)
const AlertOverlay = withProf('AlertOverlay', AlertOverlayRaw)
const ShapeOverlay = withProf('ShapeOverlay', ShapeOverlayRaw)
const TradeOverlay = withProf('TradeOverlay', TradeOverlayRaw)
const DrawObjectsOverlay = withProf('DrawObjectsOverlay', DrawObjectsOverlayRaw)
const MobileNav = withProf('MobileNav', memo(MobileNavRaw))
const RightRail = withProf('RightRail', memo(RightRailRaw))
const ScriptIndicatorRunners = withProf('ScriptIndicatorRunners', ScriptIndicatorRunnersRaw)
const LabelNav = withProf('LabelNav', LabelNavRaw)
const ChartNotes = withProf('ChartNotes', ChartNotesRaw)
const AlertToasts = withProf('AlertToasts', AlertToastsRaw)
const OrdersOverlay = withProf('OrdersOverlay', OrdersOverlayRaw)
const Shortcuts = withProf('Shortcuts', ShortcutsRaw)
const TableOverlay = withProf('TableOverlay', TableOverlayRaw)
const HostScene = withProf('HostScene', HostSceneRaw)
const ChartApp = withProf('ChartApp', ChartAppRaw)

const DEFAULT_PAN_STEP = 15
const PAN_STEP_OPTIONS = [5, 10, 15, 20, 30]
export default function App() {
  const [boot, setBoot] = useState<Boot | null>(null)
  const [error, setError] = useState('')
  const [splash, setSplash] = useState(true)
  const endSplash = useCallback(() => setSplash(false), [])
  useEffect(() => {
    let dead = false
    bootstrap(startTestLab)
      .then((b) => {
        if (!dead) setBoot(b)
      })
      .catch((e: Error) => {
        if (!dead) {
          document.getElementById('boot')?.remove()
          setError(e.message)
        }
      })
    return () => {
      dead = true
    }
  }, [])
  return (
    <>
      {boot ? (
        <>
          <ProxyGate />
          <SessionGate />
          <GlobalTooltip />
          <ChartApp boot={boot} />
        </>
      ) : (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-bg text-xs text-muted">
          {error && (
            <>
              <div>Could not load market data: {error}</div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-md bg-raised px-3 py-1.5 text-fg hover:bg-border"
              >
                Retry
              </button>
            </>
          )}
          <ProxyGate />
        </div>
      )}
      {splash && !error && <Splash ready={boot !== null} onDone={endSplash} />}
    </>
  )
}

function ChartAppRaw({ boot }: { boot: Boot }) {
  // one closer per chart: a live tick reuses the closed history instead of cloning all of it
  const [closeGaps] = useState(createGapCloser)
  const [baseBars, setBaseBars] = useState(() => closeGaps(boot.bars))
  const liveMode = useStore((s) => s.liveMode)
  const [timeframe, setTimeframe] = useState(loadTimeframe)
  const timeframeRef = useRef(timeframe)
  timeframeRef.current = timeframe
  useEffect(() => saveTimeframe(timeframe), [timeframe])
  // interval change by the user: remember the view, so a panned back one can keep its left edge
  const changeTimeframe = useCallback((next: number) => {
    if (next === timeframeRef.current) return
    const vp = viewportRef.current
    const d = displayBarsRef.current
    const last = d[d.length - 1]?.time
    if (!switchRef.current && vp && last !== undefined) {
      const di = Math.min(lowerBound(d, (vp.left + vp.right) / 2), d.length - 1)
      const bi = Math.min(lowerBound(baseRef.current, d[di].time), rawBarsRef.current.length - 1)
      const wall = rawBarsRef.current[bi]?.time
      switchRef.current = { vp, from: timeframeRef.current, panned: vp.right < last, wall }
    }
    setTimeframe(next)
  }, [])
  const [chartType, setChartType] = useState<ChartType>('candles')
  // Console column width (drag its left edge); persisted.
  const [consoleW, setConsoleW] = useState(() => {
    return local.getNumber('consoleW', 416, (v) => v >= 280 && v <= 900)
  })
  const consoleDragRef = useRef(false)
  const [browserFs, setBrowserFs] = useState(false)
  const appFs = useStore((s) => s.appFullscreen)
  const fullscreen = appFs ?? browserFs
  useEffect(() => {
    let prev: boolean | null = null
    const check = () => {
      const now =
        !!document.fullscreenElement ||
        // phones always fill the screen, so the size match only means F11 from md up
        (window.innerWidth >= 768 &&
          window.innerWidth === window.screen.width &&
          window.innerHeight === window.screen.height)
      setBrowserFs(now)
      if (prev !== null && prev !== now) useStore.getState().setAppFullscreen(null)
      prev = now
    }
    check()
    document.addEventListener('fullscreenchange', check)
    window.addEventListener('resize', check)
    return () => {
      document.removeEventListener('fullscreenchange', check)
      window.removeEventListener('resize', check)
    }
  }, [])
  const [panStep, setPanStep] = useState(DEFAULT_PAN_STEP)
  const shiftHeldRef = useRef(false)
  const chartAreaRef = useRef<HTMLDivElement>(null)
  const panStateRef = useRef<{
    panStep: number
    timeframe: number
    onViewport: (vp: Viewport) => void
  }>({
    panStep: DEFAULT_PAN_STEP,
    timeframe: 60,
    onViewport: () => {}
  })
  const tool = useStore((s) => s.tool)
  const indicators = useStore((s) => s.indicators)
  const scriptIndicators = useStore((s) => s.scriptIndicators)
  const scriptIndResults = useStore((s) => s.scriptIndResults)
  // Retain added indicators across reloads.
  useEffect(() => {
    local.setArray('indicators', indicators, 200)
  }, [indicators])

  const alerts = useStore((s) => s.alerts)
  const draws = useStore((s) => s.draws)
  const scriptHidden = useStore((s) => s.scriptHidden)
  const settingsOpen = useStore((s) => s.settingsOpen)
  const canvasSettings = useStore((s) => s.canvasSettings)
  setViewportPadding(canvasSettings.marginTop / 100, canvasSettings.marginBottom / 100)
  setPricePrecision(
    canvasSettings.precision === 'default' ? null : Number(canvasSettings.precision)
  )
  setTimezoneOffset(tzOffsetMinutes(canvasSettings.timezone))
  const sindSettingsId = useStore((s) => s.sindSettingsId)
  const setSindSettingsId = useStore((s) => s.setSindSettingsId)
  const setSettingsOpen = useStore((s) => s.setSettingsOpen)
  const scriptTitle = useStore((s) => {
    const m = /indicator\(\s*["']([^"']+)["']/.exec(s.script)
    return m ? m[1] : 'Script'
  })

  const replay = useStore((s) => s.replay)
  const baseRef = useRef(baseBars)
  baseRef.current = baseBars
  // Imported data as stored (real timestamps); baseBars holds the same bars with gaps closed.
  const rawBarsRef = useRef<Bar[]>(boot.bars)
  // Symbol loaded from an open provider (watchlist click): older history is fetched on demand.
  const remoteRef = useRef<Remote | null>(boot.remote)
  const remoteReqRef = useRef(0)
  // demo candles (no provider data yet) tick on their own until a provider symbol, dataset or import replaces them
  const demoRef = useRef(!!boot.demo)
  // layout manager: first-time user on demo candles gets the Demo layout; real data deletes it
  useEffect(() => {
    void useLayouts.getState().init(!!boot.demo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const loadingOlderRef = useRef(false)
  // closeGaps shift of an older-chunk prepend that the bars the clamp reads (barsRef) do not reflect until the next render
  const pendingLastShiftRef = useRef<{ bars: Bar[]; d: number } | null>(null)
  // the provider symbol being synced, so a slow sync of the previous symbol never blocks the next one
  const syncingRef = useRef<Remote | null>(null)
  // instrument id being opened (symbol or interval change): dims the chart and marks the legend as loading
  const pendingRef = useRef<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const setPending = (id: string | null) => {
    pendingRef.current = id
    setPendingId(id)
  }
  const [olderTick, setOlderTick] = useState(0)
  const [endOpenKey, setEndOpenKey] = useState('')
  const endShownRef = useRef('')
  // key of the open provider symbol+step (changes in showRemote), so the live socket follows symbol and timeframe
  const [streamKey, setStreamKey] = useState(boot.remote?.key ?? '')
  const [importOpen, setImportOpen] = useState(false)
  const [ordersOpen, setOrdersOpen] = useState(false)
  useEffect(() => {
    const open = () => setOrdersOpen(true)
    window.addEventListener('barsmith:import-orders', open)
    return () => window.removeEventListener('barsmith:import-orders', open)
  }, [])
  const [symbolName, setSymbolName] = useState(boot.name)
  const {
    consoleOpen,
    consoleMountedRef,
    objectsOpen,
    alertsOpen,
    journalOpen,
    accountsOpen,
    mcpOpen,
    strategyOpen,
    watchlistOpen,
    openStrategy,
    orderOpen,
    orderDock,
    setOrderDock,
    onEditAlerts,
    rail,
    panelTitle,
    closePanels
  } = useSidePanels(symbolName)
  // what a script result was computed for: a result of another symbol or interval is never drawn
  const dataKey = nav.dataKeyOf(symbolName, timeframe)
  // MCP bridge (opt-in): ?mcp=<port>.<token> connects to scripts/mcp-server.cjs; every agent tool call runs in this app (src/mcpTools.ts).
  const symbolRef = useRef(symbolName)
  symbolRef.current = symbolName
  usePriceAlerts(baseBars, symbolName)
  const lastClose = baseBars.length > 0 ? baseBars[baseBars.length - 1].close : null
  useEffect(() => {
    setChartPrice(symbolName, replay.active ? null : lastClose)
  }, [symbolName, lastClose, replay.active])
  // price alerts of other instruments and script indicators watching other instruments (any provider with a stream)
  useWatchAlerts(symbolName, timeframe)

  // Legend metadata (instrument class, market open/closed, source + bar step) lives in useSymInfo.ts
  const { symInfo, symOpenRef } = useSymInfo(symbolName, streamKey, remoteRef)

  // what the legend and the top bar show; symbolName stays the id used for data, alerts and drawings
  const displayName =
    (symInfo?.symbol === symbolName && symInfo.label) || instrumentLabel(symbolName)

  // Replay clock and clamp live in useReplayClock.ts
  useReplayClock(baseBars, baseRef)

  const splitBase = useSplitBars(baseBars, symbolName)
  const { bars } = useChartBars(splitBase, timeframe, replay)
  const displayBars = bars

  // Stable refs mirroring the latest bars/displayBars. `onViewport` and `clampViewport`
  // read these so their identities survive pans/ticks. A changing identity would tear down
  // and recreate the WebGL renderer on every pointermove (ChartCanvas mounts it in an effect
  // keyed by onViewport) — the #1 cause of "indicator lags while panning" drag stutter.
  const barsRef = useRef(bars)
  barsRef.current = bars

  const displayBarsRef = useRef(displayBars)
  displayBarsRef.current = displayBars

  const { scriptOffset, scriptBars, runnerBars, scriptAnchorRef } = useScriptWindow(
    displayBars,
    dataKey,
    symbolName,
    timeframe,
    remoteRef
  )

  // When the data window changes shape (timeframe switch, replay join/leave, history
  // truncation), the previous script-indicator results are misaligned: their firstTime no
  // longer exists in the bars array, so lowerBound() would pin them to a wrong offset and
  // draw the overlay at shifted positions until the runner re-runs. Drop them immediately
  // instead of flashing a stale line.
  useEffect(() => {
    const st = useStore.getState()
    for (const id of Object.keys(st.scriptIndResults)) {
      const r = st.scriptIndResults[id]
      if (r.firstTime === 0) continue
      const idx = lowerBound(displayBars, r.firstTime)
      if (idx >= displayBars.length || displayBars[idx]?.time !== r.firstTime) {
        st.setScriptIndResult(id, { series: [], firstTime: 0, overlay: true })
      }
    }
  }, [displayBars])

  // Viewport changes and price auto-fit live in useViewportControl.ts
  const {
    priceAutoFit,
    priceAutoFitRef,
    onViewport,
    enableAutoFit,
    disableAutoFit,
    onFitPrice,
    onFitTime
  } = useViewportControl({
    setViewport,
    displayBars,
    timeframe,
    chartAreaRef,
    viewportRef,
    barsRef,
    displayBarsRef,
    baseRef,
    remoteRef,
    pendingLastShiftRef
  })

  // the first view of a chart and of a new interval is set in useInitViewport.ts
  const initKeyRef = useRef<number | null>(null)
  // set by an interval change of the open symbol: the view as it was, and whether it was panned back from the newest candle
  // wall-clock time of the candle at the center of the view (chart time differs between intervals)
  const switchRef = useRef<IntervalSwitch | null>(null)
  useInitViewport({
    bars,
    displayBars,
    baseBars,
    timeframe,
    initKeyRef,
    switchRef,
    pendingRef,
    rawBarsRef,
    chartAreaRef,
    setViewport,
    enableAutoFit
  })

  const {
    datasetNames,
    activeName,
    selectDataset,
    openRemote,
    syncRemote,
    removeDataset,
    importBars
  } = useDatasets({
    symbolName,
    timeframe,
    closeGaps,
    setBaseBars,
    setSymbolName,
    setStreamKey,
    setPending,
    setImportOpen,
    setTimeframe,
    setEndOpenKey,
    baseRef,
    rawBarsRef,
    remoteRef,
    remoteReqRef,
    demoRef,
    syncingRef,
    pendingRef,
    loadingOlderRef,
    switchRef,
    initKeyRef,
    scriptAnchorRef,
    viewportRef,
    displayBarsRef,
    timeframeRef,
    endShownRef,
    symbolRef,
    symOpenRef
  })
  useLiveFeed({
    liveMode,
    replayActive: replay.active,
    streamKey,
    remoteRef,
    rawBarsRef,
    demoRef,
    closeGaps,
    setBaseBars,
    syncRemote
  })

  // test lab auto run: pan one step towards the oldest candle and report where the chart is
  useEffect(() => {
    const onPan = (e: Event) => {
      const report = (e as CustomEvent<LabView>).detail
      const vp = viewportRef.current
      const first = baseRef.current[0]?.time
      const rem = remoteRef.current
      if (!vp || !rem || first === undefined || initKeyRef.current === null) return
      report.key = rem.key
      report.first = rawBarsRef.current[0]?.time ?? 0
      report.done = rem.done
      const width = vp.right - vp.left
      report.atStart = vp.left < first
      const left = Math.max(vp.left - width / 3, first - width / 4)
      if (left < vp.left) onViewport({ ...vp, left, right: left + width })
    }
    window.addEventListener('barsmith:lab-pan', onPan)
    return () => window.removeEventListener('barsmith:lab-pan', onPan)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const addIndicator = useStore((s) => s.addIndicator)

  // Glides, scroll-to-latest and Alt+Shift+Right live in useViewportGlide.ts
  const {
    glide: glideRef,
    scrollLatest: scrollLatestRef,
    shift: scrollShiftRef
  } = useViewportGlide({
    viewport: viewportRef,
    displayBars: displayBarsRef,
    onViewport,
    enableAutoFit,
    marginRight: canvasSettings.marginRight
  })

  const { seamsAt, hasSaved, showSaved } = useOlderHistory({
    timeframe,
    baseBars,
    bars,
    olderTick,
    closeGaps,
    setBaseBars,
    setViewport,
    setOlderTick,
    setEndOpenKey,
    baseRef,
    barsRef,
    rawBarsRef,
    remoteRef,
    pendingRef,
    loadingOlderRef,
    initKeyRef,
    viewportRef,
    pendingLastShiftRef,
    scrollShiftRef,
    endShownRef
  })

  // Live and replay start with price auto-fit on (a manual price gesture releases it).
  // Live/replay follow of the newest candle lives in useLiveFollow.ts
  useLiveFollow({
    displayBars,
    active: liveMode,
    replayActive: replay.active,
    timeframe,
    marginRight: canvasSettings.marginRight,
    marginBottom: canvasSettings.marginBottom,
    priceAutoFit,
    priceAutoFitRef,
    setViewport,
    enableAutoFit
  })

  // Label (label.new) chart times grouped per indicator for the prev/next label buttons.
  const [labelSrc, setLabelSrc] = useState('all')
  // Alerts (per indicator) and strategy trade points (console script) as chart times.
  const [navKind, setNavKind] = useState<NavKind>('labels')
  // prev/next stepper of the navigator bar (set by LabelNav); Caps Lock + Left/Right calls it instead of panning
  const navStepRef = useRef<((dir: -1 | 1) => void) | null>(null)
  const trades = useStore((s) => s.trades)
  // Navigator, alert toast and strategy report sources live in useNavSources.ts
  const {
    labelSources,
    alertToastSources,
    alertSources,
    tradeSources,
    reportTrades,
    reportMeta,
    barTime
  } = useNavSources({
    displayBars,
    symbolName,
    timeframe,
    dataKey,
    scriptOffset,
    scriptHidden,
    scriptIndicators,
    scriptIndResults,
    alerts,
    draws,
    trades,
    onReportStart: openStrategy
  })

  // Navigator and strategy report jumps live in useChartJumps.ts
  const { replayFrom, goToLabel, focusTrade, replayTrade } = useChartJumps({
    displayBars,
    timeframe,
    viewportRef,
    glideRef,
    barTime,
    enableAutoFit,
    onViewport
  })
  const onCrosshair = useCallback(
    (info: { time: number; price: number } | null) => setCrosshair(info),
    []
  )

  // Keep the pan loop pointed at the latest viewport/step/timeframe so its
  // rAF callbacks never race React's render commit.
  panStateRef.current = { panStep, timeframe, onViewport }

  // Left/Right arrow panning lives in useKeyboardPan.ts
  useKeyboardPan({
    panState: panStateRef,
    viewport: viewportRef,
    shiftHeld: shiftHeldRef,
    navStep: navStepRef
  })

  const openRemoteRef = useRef(openRemote)
  openRemoteRef.current = openRemote
  const onSelectSymbol = useCallback(
    (p: string, s: string) => void openRemoteRef.current(instrumentId(p, s)),
    []
  )
  // Up/Down watchlist stepping lives in useWatchlistKeys.ts
  useWatchlistKeys({ remote: remoteRef, symbol: symbolRef, open: openRemoteRef })

  // Orders panel: centre the chart on an order; Orders/Notes navigator sources live in useOrderNav.ts
  const chartKey = symKey(symbolName.slice(symbolName.indexOf(':') + 1))
  const { orderSources, noteSources, onGoOrder, onNavSelect, onNavKind } = useOrderNav({
    symbolName,
    chartKey,
    timeframe,
    displayBars,
    baseLen: baseBars.length,
    olderTick,
    navKind,
    historyMax: HISTORY_MAX_BARS,
    displayBarsRef,
    timeframeRef,
    remoteRef,
    pendingRef,
    initKeyRef,
    openRemoteRef,
    changeTimeframe,
    goToLabel,
    setNavKind,
    setLabelSrc
  })
  const onReplayToggle = () => {
    const st = useStore.getState()
    if (st.replay.active) {
      st.setReplay({ active: false, playing: false, picking: false })
      return
    }
    st.setReplay({ picking: !st.replay.picking })
  }

  // Stable handlers for the memoized TopBar: refs read the latest closures, identity never changes.
  const selectDatasetRef = useRef(selectDataset)
  selectDatasetRef.current = selectDataset
  const removeDatasetRef = useRef(removeDataset)
  removeDatasetRef.current = removeDataset
  const replayToggleRef = useRef(onReplayToggle)
  replayToggleRef.current = onReplayToggle
  const onSelectDatasetStable = useCallback((n: string) => void selectDatasetRef.current(n), [])
  const onDeleteDatasetStable = useCallback((n: string) => void removeDatasetRef.current(n), [])
  const onReplayToggleStable = useCallback(() => replayToggleRef.current(), [])
  const onImportDataStable = useCallback(() => setImportOpen(true), [])

  const interactive = tool === 'cursor' || tool === 'crosshair'

  return (
    <div
      className="flex h-screen flex-col overflow-hidden bg-bg text-fg max-md:h-dvh max-md:pt-[env(safe-area-inset-top)]"
      style={
        {
          '--axis-fs': canvasSettings.textSize + 'px',
          '--axis-fg': canvasSettings.textColor,
          '--console-w': consoleW + 'px'
        } as React.CSSProperties
      }
    >
      <Shortcuts timeframe={timeframe} onTimeframe={changeTimeframe} />
      <SyncDialog />
      {!fullscreen && panelTitle && (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 inset-y-0 z-[var(--z-phone-scrim)] md:hidden"
          onClick={closePanels}
        />
      )}
      {!fullscreen && panelTitle && (
        <div className="fixed inset-x-0 bottom-[calc(55dvh+env(safe-area-inset-bottom))] z-[var(--z-phone-title)] flex h-10 items-center justify-between rounded-t-2xl border-t border-border bg-bg px-3 op-shadow-sheet md:hidden">
          <span className="text-sm font-semibold text-strong">{panelTitle}</span>
          <button
            type="button"
            aria-label="Close panel"
            onClick={closePanels}
            className="icon-btn h-9 w-9 text-fg2 hover:text-strong"
          >
            ✕
          </button>
        </div>
      )}
      {!fullscreen && (
        <div className="contents max-md:hidden">
          <TopBar
            timeframe={timeframe}
            onTimeframe={changeTimeframe}
            chartType={chartType}
            onChartType={setChartType}
            onAddIndicator={addIndicator}
            onReplayToggle={onReplayToggleStable}
            onImportData={onImportDataStable}
            symbolLabel={displayName}
            datasets={datasetNames}
            activeDataset={activeName}
            onSelectDataset={onSelectDatasetStable}
            onDeleteDataset={onDeleteDatasetStable}
            onOpenSymbol={onSelectSymbol}
          />
        </div>
      )}
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        {!fullscreen && (
          <div className="contents max-md:hidden">
            <Toolbar />
          </div>
        )}
        <ChartStage
          chartAreaRef={chartAreaRef}
          baseBars={baseBars}
          displayBars={displayBars}
          symbolName={symbolName}
          displayName={displayName}
          timeframe={timeframe}
          dataKey={dataKey}
          scriptOffset={scriptOffset}
          scriptTitle={scriptTitle}
          symInfo={symInfo}
          pendingId={pendingId}
          chartType={chartType}
          interactive={interactive}
          panStep={panStep}
          fullscreen={fullscreen}
          orderDock={orderDock}
          labelSources={labelSources}
          alertSources={alertSources}
          tradeSources={tradeSources}
          orderSources={orderSources}
          noteSources={noteSources}
          navKind={navKind}
          onNavKind={onNavKind}
          chartKey={chartKey}
          labelSrc={labelSrc}
          onNavSelect={onNavSelect}
          goToLabel={goToLabel}
          replayFrom={replayFrom}
          navStepRef={navStepRef}
          onViewport={onViewport}
          onCrosshair={onCrosshair}
          scrollLatestRef={scrollLatestRef}
          priceAutoFit={priceAutoFit}
          disableAutoFit={disableAutoFit}
          onFitPrice={onFitPrice}
          onFitTime={onFitTime}
          seamsAt={seamsAt}
          hasSaved={hasSaved}
          showSaved={showSaved}
          remoteRef={remoteRef}
          endOpenKey={endOpenKey}
          setEndOpenKey={setEndOpenKey}
          alertToastSources={alertToastSources}
          onEditAlerts={onEditAlerts}
        />
        <Suspense fallback={null}>
          {settingsOpen && (
            <InputsDialog title={scriptTitle} onClose={() => setSettingsOpen(false)} />
          )}
          {ordersOpen && <OrdersDialog onClose={() => setOrdersOpen(false)} />}
          {importOpen && (
            <ImportDialog onImport={importBars} canMerge onClose={() => setImportOpen(false)} />
          )}
        </Suspense>
        <CanvasSettingsDialog
          panStep={panStep}
          onPanStep={setPanStep}
          panStepOptions={PAN_STEP_OPTIONS}
        />
        <Suspense fallback={null}>
          {sindSettingsId && (
            <InputsDialog
              indId={sindSettingsId}
              title={scriptIndicators.find((i) => i.id === sindSettingsId)?.title ?? 'Script'}
              onClose={() => setSindSettingsId(null)}
            />
          )}
        </Suspense>
        <ScriptIndicatorRunners bars={runnerBars} chartId={CHART_ID} dataKey={dataKey} />
        <Suspense fallback={null}>
          {!fullscreen && mcpOpen && <McpPanel />}
          {!fullscreen && strategyOpen && (
            <StrategyPanel
              bars={displayBars}
              trades={reportTrades}
              meta={reportMeta}
              onFocusTrade={focusTrade}
              onReplayTrade={replayTrade}
            />
          )}
        </Suspense>
        {/* ConsolePanel stays mounted (hidden when closed) so console state survives toggling.
            It only runs the script on explicit Run; chart indicators run in ScriptIndicatorRunners. */}
        <div
          className={
            'relative flex shrink-0 flex-col border-s border-border bg-bg max-md:fixed max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:z-[var(--z-phone-panel)] max-md:h-[calc(55dvh+env(safe-area-inset-bottom))] max-md:pb-[env(safe-area-inset-bottom)] max-md:w-full max-md:border-s-0 max-md:border-t ' +
            (fullscreen ||
            !(
              consoleOpen ||
              watchlistOpen ||
              objectsOpen ||
              alertsOpen ||
              journalOpen ||
              accountsOpen ||
              orderOpen
            )
              ? 'hidden '
              : '') +
            (consoleOpen ? 'w-[var(--console-w)]' : accountsOpen || orderOpen ? 'w-80' : 'w-64')
          }
        >
          {consoleOpen && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize chart and editor"
              title="Drag to resize (double-click to reset)"
              className="absolute left-0 top-0 z-[var(--z-overlay)] h-full w-1.5 -translate-x-1/2 cursor-col-resize touch-none hover:bg-accent"
              onPointerDown={(e) => {
                consoleDragRef.current = true
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                if (!consoleDragRef.current) return
                const right = e.currentTarget.parentElement?.getBoundingClientRect().right ?? 0
                const max = Math.min(900, window.innerWidth - 360)
                setConsoleW(Math.round(Math.min(max, Math.max(280, right - e.clientX))))
              }}
              onPointerUp={(e) => {
                consoleDragRef.current = false
                e.currentTarget.releasePointerCapture(e.pointerId)
                local.setNumber('consoleW', consoleW)
              }}
              onDoubleClick={() => {
                setConsoleW(416)
                local.setNumber('consoleW', 416)
              }}
            />
          )}
          <div className={consoleOpen ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
            {(consoleOpen || consoleMountedRef.current) && (
              <Suspense fallback={null}>
                <ConsolePanel bars={scriptBars} />
              </Suspense>
            )}
          </div>
          {orderOpen && !fullscreen && (
            <div ref={setOrderDock} className="flex min-h-0 flex-1 flex-col" />
          )}
          {accountsOpen && !orderOpen && (
            <div className="flex min-h-0 w-full flex-1 flex-col">
              <AccountPanel symbol={symbolName} chartKey={chartKey} onGo={onGoOrder} />
            </div>
          )}
          {(watchlistOpen || objectsOpen || alertsOpen || journalOpen) && (
            <div className="flex min-h-0 w-full flex-1 flex-col">
              {watchlistOpen && <Watchlist grow active={symbolName} onSelect={onSelectSymbol} />}
              <Suspense fallback={null}>
                {objectsOpen && <ObjectsPanel />}
                {alertsOpen && <AlertsPanel />}
                {journalOpen && (
                  <JournalPanel
                    symbol={symbolName}
                    tf={
                      timeframe >= 86400
                        ? timeframe / 86400 + 'D'
                        : timeframe >= 3600
                          ? timeframe / 3600 + 'h'
                          : timeframe / 60 + 'm'
                    }
                  />
                )}
              </Suspense>
            </div>
          )}
        </div>
        {!fullscreen && (
          <div className="contents max-md:hidden">
            <RightRail {...rail} />
          </div>
        )}
      </div>
      {!fullscreen && (
        <MobileNav
          {...rail}
          closePanels={closePanels}
          timeframe={timeframe}
          onTimeframe={changeTimeframe}
          chartType={chartType}
          onChartType={setChartType}
          onAddIndicator={addIndicator}
          onReplayToggle={onReplayToggleStable}
          onImportData={onImportDataStable}
          symbolLabel={displayName}
          symbolId={symbolName}
          datasets={datasetNames}
          activeDataset={activeName}
          onSelectDataset={onSelectDatasetStable}
          onDeleteDataset={onDeleteDatasetStable}
          onOpenSymbol={onSelectSymbol}
        />
      )}
    </div>
  )
}

// The chart column. It alone subscribes to the viewport store, so a pan step re-renders it and not ChartApp.
type Nav = ComponentProps<typeof LabelNav>
type Control = ReturnType<typeof useViewportControl>
interface ChartStageProps {
  chartAreaRef: RefObject<HTMLDivElement>
  baseBars: Bar[]
  displayBars: Bar[]
  symbolName: string
  displayName: string
  timeframe: number
  dataKey: string
  scriptOffset: number
  scriptTitle: string
  symInfo: ReturnType<typeof useSymInfo>['symInfo']
  pendingId: string | null
  chartType: ChartType
  interactive: boolean
  panStep: number
  fullscreen: boolean
  orderDock: ReturnType<typeof useSidePanels>['orderDock']
  labelSources: Nav['groups']['labels']
  alertSources: Nav['groups']['alerts']
  tradeSources: Nav['groups']['strategy']
  orderSources: Nav['groups']['orders']
  noteSources: Nav['groups']['notes']
  navKind: NavKind
  onNavKind: Nav['onKind']
  chartKey: string
  labelSrc: string
  onNavSelect: Nav['onSelect']
  goToLabel: Nav['onGo']
  replayFrom: Nav['onReplay']
  navStepRef: Nav['stepRef']
  onViewport: Control['onViewport']
  onCrosshair: (info: { time: number; price: number } | null) => void
  scrollLatestRef: ReturnType<typeof useViewportGlide>['scrollLatest']
  priceAutoFit: boolean
  disableAutoFit: Control['disableAutoFit']
  onFitPrice: Control['onFitPrice']
  onFitTime: Control['onFitTime']
  seamsAt: ReturnType<typeof useOlderHistory>['seamsAt']
  hasSaved: boolean
  showSaved: ReturnType<typeof useOlderHistory>['showSaved']
  remoteRef: MutableRefObject<Remote | null>
  endOpenKey: string
  setEndOpenKey: (key: string) => void
  alertToastSources: ComponentProps<typeof AlertToasts>['sources']
  onEditAlerts: ComponentProps<typeof AlertToasts>['onEdit']
}

function ChartStageRaw({
  chartAreaRef,
  baseBars,
  displayBars,
  symbolName,
  displayName,
  timeframe,
  dataKey,
  scriptOffset,
  scriptTitle,
  symInfo,
  pendingId,
  chartType,
  interactive,
  panStep,
  fullscreen,
  orderDock,
  labelSources,
  alertSources,
  tradeSources,
  orderSources,
  noteSources,
  navKind,
  onNavKind,
  chartKey,
  labelSrc,
  onNavSelect,
  goToLabel,
  replayFrom,
  navStepRef,
  onViewport,
  onCrosshair,
  scrollLatestRef,
  priceAutoFit,
  disableAutoFit,
  onFitPrice,
  onFitTime,
  seamsAt,
  hasSaved,
  showSaved,
  remoteRef,
  endOpenKey,
  setEndOpenKey,
  alertToastSources,
  onEditAlerts
}: ChartStageProps) {
  const viewport = useViewport()
  const indicators = useStore((s) => s.indicators)
  const scriptIndicators = useStore((s) => s.scriptIndicators)
  const scriptIndResults = useStore((s) => s.scriptIndResults)
  const hlines = useStore((s) => s.hlines)
  const scriptSeries = useStore((s) => s.series)
  const bgcolors = useStore((s) => s.bgcolors)
  const alerts = useStore((s) => s.alerts)
  const shapes = useStore((s) => s.shapes)
  const draws = useStore((s) => s.draws)
  const fills = useStore((s) => s.fills)
  const scriptOverlay = useStore((s) => s.scriptOverlay)
  const scriptHidden = useStore((s) => s.scriptHidden)
  const canvasSettings = useStore((s) => s.canvasSettings)
  const replay = useStore((s) => s.replay)
  const trades = useStore((s) => s.trades)
  const openTrade = useStore((s) => s.openTrade)
  const tradeOverlayTrades = useMemo(
    () => (openTrade ? [...trades, openTrade] : trades),
    [trades, openTrade]
  )

  // Only the TIME window decides which overlay points are visible; price-only changes
  // (vertical pan/zoom) reuse identical clipped arrays and must not rebuild them.
  const overlayWindow = useMemo(
    () => (viewport ? { left: viewport.left, right: viewport.right } : undefined),
    [viewport?.left, viewport?.right]
  )

  profStart('overlays')
  const overlays = useMemo(() => {
    const indWin = overlayWindow
    const out = computeIndicatorOverlays(
      displayBars,
      indicators.filter((i) => !i.hidden && (i.chartId ?? CHART_ID) === CHART_ID),
      CHART_ID,
      indWin
    )
    // Script plots render as a line on top of indicators, right-aligned to the latest
    // candles; clipped + cached per series identity and visible window (overlayCache.ts),
    // so pans/zooms reuse identical arrays instead of rebuilding them per frame.
    if (!scriptHidden && scriptOverlay && scriptSeries.length > 0 && displayBars.length > 0) {
      out.push(...scriptPlotOverlays(displayBars, scriptSeries, scriptOffset, overlayWindow))
    }
    if (!scriptHidden && scriptOverlay && hlines.length > 0 && displayBars.length > 1) {
      const t0 = displayBars[0].time
      const t1 = displayBars[displayBars.length - 1].time
      hlines.forEach((price, k) => {
        out.push({
          id: 'smithscript-hline-' + k,
          color: 'var(--color-warn)',
          points: {
            time: Float64Array.of(t0, t1),
            value: Float64Array.of(price, price),
            length: 2
          },
          width: 1,
          dashed: true
        })
      })
    }
    out.push(
      ...scriptIndicatorOverlays(
        displayBars,
        scriptIndicators,
        scriptIndResults,
        CHART_ID,
        overlayWindow,
        dataKey
      )
    )
    return out
  }, [
    timeframe,
    dataKey,
    displayBars,
    indicators,
    scriptSeries,
    scriptOverlay,
    hlines,
    scriptHidden,
    scriptOffset,
    scriptIndicators,
    scriptIndResults,
    overlayWindow
  ])
  profEnd('overlays')

  // Time ticks, price grid and price axis width live in useAxisTicks.ts
  const { barSec, timeAxisRef, xTicks, gridX, gridY, priceAxisW } = useAxisTicks({
    viewport,
    displayBars,
    timeframe,
    canvasSettings,
    chartAreaRef
  })

  return (
    <main
      className="relative flex min-w-0 flex-1 flex-col max-md:order-1 max-md:min-h-0"
      style={{ '--price-w': priceAxisW + 'px' } as React.CSSProperties}
    >
      <HostScene>
        <div ref={chartAreaRef} className="relative min-h-0 flex-1">
          <FloatingToolbar />
          <ReplayBar step={replayStep(baseBars)} />
          {viewport && (
            <ChartNotes
              bars={displayBars}
              viewport={viewport}
              symbol={symbolName}
              tf={timeframe || 60}
            />
          )}
          {viewport && (
            <LabelNav
              groups={{
                labels: labelSources,
                alerts: alertSources,
                strategy: tradeSources,
                orders: orderSources,
                notes: noteSources
              }}
              kind={navKind}
              onKind={onNavKind}
              selected={navKind === 'orders' ? chartKey : labelSrc}
              onSelect={onNavSelect}
              center={(viewport.left + viewport.right) / 2}
              step={timeframe || 60}
              onGo={goToLabel}
              onReplay={replayFrom}
              stepRef={navStepRef}
              latestVisible={
                displayBars.length > 0 && viewport.right < displayBars[displayBars.length - 1].time
              }
            />
          )}
          <SceneRegionEl
            name="plot"
            className="pointer-events-none absolute inset-y-0 left-0 right-[var(--price-w)]"
          />
          <div
            className="absolute bottom-0 left-0 right-[var(--price-w)] top-0"
            onContextMenu={openPriceMenu}
          >
            {viewport && (
              <>
                <ChartCanvas
                  bars={displayBars}
                  viewport={viewport}
                  onViewport={onViewport}
                  chartType={chartType}
                  interactive={interactive}
                  gridX={gridX}
                  gridY={gridY}
                  onCrosshair={onCrosshair}
                  panStepSeconds={panStep * (timeframe || 60)}
                  overlays={overlays}
                  settings={canvasSettings}
                  under={
                    <>
                      <BgColorOverlay
                        bars={displayBars}
                        viewport={viewport}
                        bgcolors={scriptHidden || !scriptOverlay ? [] : bgcolors}
                        offset={scriptOffset}
                        barSeconds={timeframe || 60}
                      />
                      <FillOverlay
                        bars={displayBars}
                        viewport={viewport}
                        series={scriptSeries}
                        fills={scriptHidden || !scriptOverlay ? [] : fills}
                        offset={scriptOffset}
                      />
                      {scriptIndicators
                        .filter((si) => !si.hidden && (si.chartId ?? CHART_ID) === CHART_ID)
                        .map((si) => {
                          const r = scriptIndResults[si.id]
                          if (!r) return null
                          if (r.dataKey !== undefined && r.dataKey !== dataKey) return null
                          if (r.overlay === false) return null
                          const off = lowerBound(displayBars, r.firstTime)
                          return (
                            <Fragment key={si.id}>
                              <BgColorOverlay
                                bars={displayBars}
                                viewport={viewport}
                                bgcolors={r.bgcolors ?? []}
                                offset={off}
                                barSeconds={timeframe || 60}
                              />
                              <FillOverlay
                                bars={displayBars}
                                viewport={viewport}
                                series={r.series}
                                fills={r.fills ?? []}
                                offset={off}
                              />
                            </Fragment>
                          )
                        })}
                    </>
                  }
                />
                <>
                  <ShapeOverlay
                    bars={displayBars}
                    viewport={viewport}
                    shapes={scriptHidden || !scriptOverlay ? [] : shapes}
                    offset={scriptOffset}
                  />
                  <TradeOverlay
                    bars={displayBars}
                    viewport={viewport}
                    trades={scriptHidden ? [] : tradeOverlayTrades}
                    offset={scriptOffset}
                  />
                  <DrawObjectsOverlay
                    bars={displayBars}
                    viewport={viewport}
                    draws={scriptHidden ? [] : draws}
                    offset={scriptOffset}
                  />
                  <TableOverlay draws={scriptHidden ? [] : draws} />
                  <OrdersOverlay bars={displayBars} viewport={viewport} symbol={symbolName} />
                  <AlertOverlay
                    bars={displayBars}
                    viewport={viewport}
                    alerts={scriptHidden ? [] : alerts}
                    offset={scriptOffset}
                  />
                  {scriptIndicators
                    .filter((si) => !si.hidden && (si.chartId ?? CHART_ID) === CHART_ID)
                    .map((si) => {
                      const r = scriptIndResults[si.id]
                      if (!r) return null
                      if (r.dataKey !== undefined && r.dataKey !== dataKey) return null
                      if (r.overlay === false) return null
                      const off = lowerBound(displayBars, r.firstTime)
                      return (
                        <Fragment key={si.id}>
                          <ShapeOverlay
                            bars={displayBars}
                            viewport={viewport}
                            shapes={r.shapes ?? []}
                            offset={off}
                          />
                          <DrawObjectsOverlay
                            bars={displayBars}
                            viewport={viewport}
                            draws={r.draws ?? []}
                            offset={off}
                          />
                          <TableOverlay draws={r.draws ?? []} />
                          <TradeOverlay
                            bars={displayBars}
                            viewport={viewport}
                            trades={r.trades ?? []}
                            offset={off}
                          />
                          <AlertOverlay
                            bars={displayBars}
                            viewport={viewport}
                            alerts={r.alerts ?? []}
                            offset={off}
                          />
                        </Fragment>
                      )
                    })}
                </>
                <AlertEditDialog />
                {/* dims at once on a symbol or interval change; below the legend (--z-hud) */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 z-[var(--z-overlay)] bg-bg"
                  style={{ opacity: pendingId ? 0.6 : 0 }}
                />
                <ChartLegend
                  loading={pendingId ? instrumentLabel(pendingId) : undefined}
                  bars={displayBars}
                  symbol={displayName}
                  symbolId={parseInstrument(symbolName) ? symbolName : undefined}
                  timeframeLabel={intervalLabel(timeframe)}
                  kind={symInfo?.kind}
                  source={symInfo?.source}
                  marketOpen={symInfo?.open}
                  scriptTitle={scriptTitle}
                  series={scriptSeries}
                  scriptOffset={scriptOffset}
                  overlays={overlays}
                />
                {replay.picking && baseBars.length > 0 && (
                  <ReplayPicker
                    viewport={viewport}
                    firstTime={baseBars[0].time}
                    lastTime={baseBars[baseBars.length - 1].time}
                  />
                )}
                <DrawingOverlay bars={displayBars} viewport={viewport} />
                <PriceAlertLines viewport={viewport} />
                <TradeLines viewport={viewport} symbol={symbolName} />
                <TradeWidget symbol={symbolName} dock={fullscreen ? undefined : orderDock} />
              </>
            )}
          </div>
          {viewport && (
            <>
              {displayBars.length > 0 &&
                viewport.right < displayBars[displayBars.length - 1].time && (
                  <div className="absolute bottom-2 right-[calc(var(--price-w)+32px)] z-[var(--z-overlay)]">
                    <button
                      type="button"
                      onClick={() => scrollLatestRef.current()}
                      aria-label="Scroll to the most recent bar"
                      className="icon-btn h-9 w-9 bg-bg/90 text-fg ring-1 ring-border hover:text-strong"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m6 17 5-5-5-5" />
                        <path d="m13 17 5-5-5-5" />
                      </svg>
                    </button>
                  </div>
                )}
              <AxisBar
                orientation="price"
                viewport={viewport}
                onViewport={onViewport}
                onManualStart={disableAutoFit}
                className="absolute bottom-0 right-0 top-0 w-[var(--price-w)] cursor-ns-resize select-none border-l border-border bg-bg"
                onFit={onFitPrice}
              >
                <>
                  <SceneRegionEl name="price" className="pointer-events-none absolute inset-0" />
                  <PriceTicks
                    viewport={viewport}
                    ticks={gridY}
                    textSize={canvasSettings.textSize}
                    textColor={canvasSettings.textColor}
                    precision={canvasSettings.precision}
                  />
                  <PriceTags
                    viewport={viewport}
                    bars={displayBars}
                    step={timeframe || 60}
                    countdown={!replay.active && symInfo?.open !== false}
                  />
                </>
                <AlertPriceLabels viewport={viewport} />
                <CrosshairPriceLabel viewport={viewport} />
              </AxisBar>
              <CrosshairMenu viewport={viewport} symbol={symbolName} />
              {seamsAt.map((s) => (
                <SeamMarker
                  key={s.time}
                  at={(s.at - viewport.left) / (viewport.right - viewport.left)}
                  zero={(0 - viewport.bottom) / (viewport.top - viewport.bottom || 1)}
                />
              ))}
              {remoteRef.current &&
                (remoteRef.current.done || baseBars.length >= HISTORY_MAX_BARS) &&
                baseBars.length > 0 &&
                viewport.left < baseBars[0].time && (
                  <HistoryEndMarker
                    at={(baseBars[0].time - viewport.left) / (viewport.right - viewport.left)}
                    zero={(0 - viewport.bottom) / (viewport.top - viewport.bottom || 1)}
                    reason={remoteRef.current.done ? (remoteRef.current.end ?? 'start') : 'cap'}
                    bars={baseBars.length}
                    open={endOpenKey === remoteRef.current.key}
                    onShowSaved={hasSaved ? () => void showSaved() : undefined}
                    onToggle={(open) => setEndOpenKey(open ? (remoteRef.current?.key ?? '') : '')}
                  />
                )}
            </>
          )}
        </div>
        {viewport && !scriptHidden && !scriptOverlay && scriptSeries.length > 0 && (
          <MemoSubPane
            onViewport={onViewport}
            bars={displayBars}
            viewport={viewport}
            series={scriptSeries}
            offset={scriptOffset}
            hlines={hlines}
            fills={fills}
            bgcolors={bgcolors}
            barSeconds={timeframe || 60}
            shapes={shapes}
            title={scriptTitle}
          />
        )}
        {viewport &&
          scriptIndicators
            .filter((si) => !si.hidden && (si.chartId ?? CHART_ID) === CHART_ID)
            .map((si) => {
              const r = scriptIndResults[si.id]
              if (!r || r.overlay !== false || r.series.length === 0) return null
              if (r.dataKey !== undefined && r.dataKey !== dataKey) return null
              return (
                <MemoSubPane
                  onViewport={onViewport}
                  key={si.id}
                  bars={displayBars}
                  viewport={viewport}
                  series={r.series}
                  offset={lowerBound(displayBars, r.firstTime)}
                  hlines={r.hlines ?? []}
                  fills={r.fills ?? []}
                  bgcolors={r.bgcolors ?? []}
                  barSeconds={timeframe || 60}
                  shapes={r.shapes ?? []}
                  indId={si.id}
                />
              )
            })}
        {viewport && (
          <div className="relative h-6 shrink-0">
            <AxisBar
              orientation="time"
              viewport={viewport}
              onViewport={onViewport}
              className="absolute bottom-0 left-0 right-[var(--price-w)] h-6 cursor-ew-resize select-none border-t border-border bg-bg"
              panStepSeconds={panStep * (timeframe || 60)}
              onFit={onFitTime}
            >
              <div ref={timeAxisRef} className="pointer-events-none absolute inset-0">
                <SceneRegionEl name="time" className="pointer-events-none absolute inset-0" />
                <>
                  <TimeTicks
                    viewport={viewport}
                    ticks={xTicks}
                    textSize={canvasSettings.textSize}
                    textColor={canvasSettings.textColor}
                  />
                </>
              </div>
              <CrosshairTimeLabel viewport={viewport} barSeconds={barSec} />
              <ReplayCutLabel viewport={viewport} />
            </AxisBar>
            <div className="absolute bottom-0 right-0 z-[var(--z-hud)] flex h-6 w-[var(--price-w)] items-center justify-center gap-0.5 border-l border-t border-border bg-bg">
              <button
                type="button"
                title={priceAutoFit ? 'Auto-fit price: on (click to turn off)' : 'Auto-fit price'}
                onClick={() => (priceAutoFit ? disableAutoFit() : onFitPrice())}
                className={
                  'icon-btn h-5 w-5 ' +
                  (priceAutoFit ? '!text-accent bg-accent/15 hover:bg-accent/25' : 'hover:text-fg')
                }
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 3h16" />
                  <path d="M4 21h16" />
                  <path d="M12 7v10" />
                  <path d="m9 10 3-3 3 3" />
                  <path d="m9 14 3 3 3-3" />
                </svg>
              </button>
              <button
                type="button"
                title="Settings"
                aria-label="Settings"
                onClick={() => useStore.getState().setCanvasSettingsOpen(true)}
                className="icon-btn h-5 w-5 text-muted hover:text-fg"
              >
                <Icon name="settings" size={14} className="text-fg2" />
              </button>
            </div>
          </div>
        )}
        {viewport && (
          <AlertToasts
            bars={displayBars}
            sources={alertToastSources}
            symbol={displayName}
            active={!replay.picking}
            resetKey={symbolName + '|' + timeframe}
            onEdit={onEditAlerts}
          />
        )}
        <IndicatorSettings />
        <DrawingSettings />
      </HostScene>
    </main>
  )
}

const ChartStage = withProf('ChartStage', memo(ChartStageRaw))

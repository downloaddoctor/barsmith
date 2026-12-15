import { ProxyGate } from './components/ProxySetup'
import { useProxyState } from './components/ProxyStatus'
import { GlobalTooltip } from './components/Tooltip'
import { Splash } from './components/Splash'
import { demoTick } from './bars/demoData'
import { useLayouts } from './chart/layoutManager'
import { Fragment, Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  aggregateBars,
  aggregateTail,
  setTimeShiftsFromBars,
  axisTicks,
  formatPrice,
  niceStep,
  priceRangeIn,
  panViewport,
  viewportForWindow,
  visibleWindow
} from '@barsmith/chart-engine'
import type { Bar, ChartType, Viewport } from '@barsmith/chart-engine'
import {
  mergeBars,
  createGapCloser,
  instrumentId,
  instrumentLabel,
  market,
  parseInstrument
} from '@barsmith/data-adapters'
import type { ImportMode } from '@barsmith/data-adapters'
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
import {
  saveDataset,
  loadDataset,
  listDatasets,
  deleteDataset,
  getActiveDataset,
  setActiveDataset
} from './data/datasetStore'
import { setViewportPadding, setPricePrecision, setTimezoneOffset } from '@barsmith/chart-engine'
import { tzOffsetMinutes } from './bars/timezones'
import {
  AlertEditDialog,
  CanvasSettingsDialog,
  DrawingSettings,
  IndicatorSettings
} from './components/lazyDialogs'
import { ReplayPicker } from './components/ReplayPicker'
import { ReplayBar } from './components/ReplayBar'
import { LabelNav } from './components/LabelNav'
import type { NavKind } from './components/LabelNav'
import { DEFAULT_CHART_ID as CHART_ID } from './state/chartId'
import { ScriptIndicatorRunners } from './components/ScriptIndicatorRunners'
import { scriptIndicatorOverlays, lowerBound } from './script/scriptIndicatorOverlays'
import { scriptPlotOverlays } from './chart/overlayCache'
import { replayCount, replayCut, replayStep } from './chart/replayFeed'
import { useStore } from './state/store'
import type { TradeUi } from './state/store'
import { OrdersOverlay } from './components/OrdersOverlay'
import { ChartNotes } from './components/ChartNotes'
import { SyncDialog } from './components/SyncDialog'
import { useNotes } from './workspace/notesStore'
import { OrdersDialog } from './components/OrdersDialog'
import { AccountPanel } from './components/AccountPanel'
import { useOrders } from './trading/ordersStore'
import { useTrading } from './trading/trading'
import { adjustOrders, useSplits } from './trading/splits'
import { symKey } from './trading/orders'
import type { Order } from './trading/orders'
import { clearIndicatorCaches, computeIndicatorOverlays } from './script/indicators'
import { TopBar as TopBarRaw } from './components/TopBar'
import { Toolbar as ToolbarRaw } from './components/Toolbar'
import { ChartCanvas as ChartCanvasRaw } from './components/ChartCanvas'
import { DrawingOverlay as DrawingOverlayRaw } from './components/DrawingOverlay'
import { ChartLegend as ChartLegendRaw } from './components/ChartLegend'
import { AxisBar as AxisBarRaw } from './components/AxisBar'
import { PriceTags as PriceTagsRaw } from './components/PriceTags'
import { CrosshairPriceLabel, CrosshairTimeLabel } from './components/CrosshairLabels'
import { AlertPriceLabels, PriceAlertLines } from './components/PriceAlertLines'
import { TradeLines } from './components/TradeLines'
import { CrosshairMenu, openPriceMenu } from './components/CrosshairMenu'
import { MobileNav } from './components/MobileNav'
import { TradeWidget } from './components/TradeWidget'
import { usePriceAlerts } from './alerts/priceAlerts'
import { useWatchAlerts } from './alerts/watchAlerts'
import { setCrosshair } from './chart/crosshairStore'
import { BgColorOverlay as BgColorOverlayRaw } from './components/BgColorOverlay'
import { HostScene } from './components/HostScene'
import { SceneRegionEl } from './components/SceneCanvas'
import { PriceTicks as PriceTicksRaw, TimeTicks as TimeTicksRaw } from './components/AxisTicks'
import { FillOverlay as FillOverlayRaw } from './components/FillOverlay'
import { AlertOverlay as AlertOverlayRaw } from './components/AlertOverlay'
import { AlertToasts } from './components/AlertToasts'
import { ShapeOverlay as ShapeOverlayRaw } from './components/ShapeOverlay'
import { TradeOverlay as TradeOverlayRaw } from './components/TradeOverlay'
import { DrawObjectsOverlay as DrawObjectsOverlayRaw } from './components/DrawObjectsOverlay'
import { TableOverlay } from './components/TableOverlay'
import { SubPane } from './components/SubPane'
import { Watchlist as WatchlistRaw } from './components/Watchlist'
import {
  LATEST_BARS,
  INITIAL_CANDLES,
  bootstrap,
  loadNewer,
  loadOlder,
  makeRemote,
  nativeStep,
  parseKey
} from './bars/remoteData'
import { archived, fullHistory, liveFeed, openWindow, savedOlder } from './bars/barRepo'
import { startTestLab, type LabView } from './dev/testLab'
import type { Boot, Remote } from './bars/remoteData'
import { FloatingToolbar } from './components/FloatingToolbar'
import { RightRail } from './components/RightRail'
import { Shortcuts } from './components/Shortcuts'
import { intervalLabel, loadTimeframe, saveTimeframe } from './bars/intervals'
import { Icon } from './components/Icon'
import { HistoryEndMarker } from './components/HistoryEndMarker'
import { SeamMarker } from './components/SeamMarker'
import * as nav from './script/navSources'
import { clampViewportToBars, timeShiftDelta } from './chart/viewportMath'
import { useKeyboardPan } from './chart/useKeyboardPan'
import { useViewportGlide } from './chart/useViewportGlide'
import { useLiveFollow } from './chart/useLiveFollow'
import { useWatchlistKeys } from './components/useWatchlistKeys'
import { useOrderNav } from './components/useOrderNav'
import { useNavSources } from './components/useNavSources'
import { useReplayClock } from './chart/useReplayClock'
import { profEnd, profStart, withProf } from './dev/prof'
import { local } from './data'

// SubPane re-renders only when its own props change, so unrelated store updates skip it.
const MemoSubPane = withProf('SubPane', memo(SubPane))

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

// One shared 2D context for price-axis text measurement (created lazily).
let priceMeasureCtx: CanvasRenderingContext2D | null = null
let bodyFont = ''
let bodyFontKey = -1

const INITIAL_VISIBLE_BARS = 300
// New chart: same px-per-bar as the time-axis double-click fit.
const INITIAL_FIT_BAR_PX = 8
const DEFAULT_PAN_STEP = 15
const PAN_STEP_OPTIONS = [5, 10, 15, 20, 30]
const SCRIPT_INITIAL_BARS = 3000
const SCRIPT_CAP_BARS = 20000
const wallBound = (bars: { time: number; rt?: number }[], t: number): number => {
  let lo = 0
  let hi = bars.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((bars[mid].rt ?? bars[mid].time) < t) lo = mid + 1
    else hi = mid
  }
  return lo
}
const HISTORY_MAX_BARS = 400000
const HISTORY_CHUNK_MAX_BASE = 100000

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
        if (!dead) setError(e.message)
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
          <GlobalTooltip />
          <ChartApp boot={boot} />
        </>
      ) : (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[color:var(--c-bg)] text-xs text-[color:var(--c-muted)]">
          {error && (
            <>
              <div>Could not load market data: {error}</div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-md bg-[color:var(--c-raised)] px-3 py-1.5 text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]"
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

function ChartApp({ boot }: { boot: Boot }) {
  // one closer per chart: a live tick reuses the closed history instead of cloning all of it
  const [closeGaps] = useState(createGapCloser)
  const [baseBars, setBaseBars] = useState(() => closeGaps(boot.bars))
  const liveMode = useStore((s) => s.liveMode)
  const [timeframe, setTimeframe] = useState(loadTimeframe)
  const timeframeRef = useRef(timeframe)
  timeframeRef.current = timeframe
  useEffect(() => saveTimeframe(timeframe), [timeframe])
  // interval change by the user: remember the view, so a panned back one can keep its left edge
  const changeTimeframe = (next: number) => {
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
  }
  const [scriptLen, setScriptLen] = useState(SCRIPT_INITIAL_BARS)
  const [chartType, setChartType] = useState<ChartType>('candles')
  const [viewport, setViewport] = useState<Viewport | null>(null)
  const [consoleOpen, setConsoleOpen] = useState(false)
  // Console loads on first open, then stays mounted (hidden) so its state survives toggling.
  const consoleMountedRef = useRef(false)
  if (consoleOpen) consoleMountedRef.current = true
  // Console column width (drag its left edge); persisted.
  const [consoleW, setConsoleW] = useState(() => {
    return local.getNumber('consoleW', 416, (v) => v >= 280 && v <= 900)
  })
  const consoleDragRef = useRef(false)
  useEffect(() => {
    const open = () => setConsoleOpen(true)
    window.addEventListener('barsmith:open-console', open)
    return () => window.removeEventListener('barsmith:open-console', open)
  }, [])
  const [objectsOpen, setObjectsOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [journalOpen, setJournalOpen] = useState(false)
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [mcpOpen, setMcpOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('mcp')
  )
  const [strategyOpen, setStrategyOpen] = useState(false)
  const [watchlistOpen, setWatchlistOpen] = useState(false)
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
  const [priceAutoFit, setPriceAutoFit] = useState(false)
  const priceAutoFitRef = useRef(false)
  const panStateRef = useRef<{
    viewport: Viewport | null
    panStep: number
    timeframe: number
    onViewport: (vp: Viewport) => void
  }>({
    viewport: null,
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

  const hlines = useStore((s) => s.hlines)
  const scriptSeries = useStore((s) => s.series)
  const bgcolors = useStore((s) => s.bgcolors)
  const alerts = useStore((s) => s.alerts)
  const shapes = useStore((s) => s.shapes)
  const draws = useStore((s) => s.draws)
  const fills = useStore((s) => s.fills)
  const scriptOverlay = useStore((s) => s.scriptOverlay)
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
  const streamUpRef = useRef(false)
  const [importOpen, setImportOpen] = useState(false)
  const [ordersOpen, setOrdersOpen] = useState(false)
  useEffect(() => {
    const open = () => setOrdersOpen(true)
    window.addEventListener('barsmith:import-orders', open)
    return () => window.removeEventListener('barsmith:import-orders', open)
  }, [])
  const [symbolName, setSymbolName] = useState(boot.name)
  // what a script result was computed for: a result of another symbol or interval is never drawn
  const dataKey = nav.dataKeyOf(symbolName, timeframe)
  const [datasetNames, setDatasetNames] = useState<string[]>([])
  const [activeName, setActiveName] = useState<string | null>(null)
  const refreshDatasets = async () => {
    // per-interval caches ('binance:BTCUSDT@900') are internal: list only the symbol
    setDatasetNames((await listDatasets()).map((d) => d.name).filter((n) => !/(@|~)\d+$/.test(n)))
    const act = await getActiveDataset()
    setActiveName(act ? act.replace(/@\d+$/, '') : act)
  }
  const selectDataset = async (name: string) => {
    const rk = parseKey(name)
    if (rk) return openRemote(rk.id)
    // a provider request still in flight must not replace the dataset
    ++remoteReqRef.current
    setPending(null)
    demoRef.current = false
    useLayouts.getState().leaveDemo()
    const d = await loadDataset(name)
    clearIndicatorCaches()
    if (!d || d.bars.length < 2) return
    setSymbolName(d.name)
    setActiveName(d.name)
    remoteRef.current = null
    switchRef.current = null
    initKeyRef.current = null
    rawBarsRef.current = d.bars
    setBaseBars(closeGaps(d.bars))
    void saveDataset(d.name, d.bars).then(refreshDatasets)
  }
  const showRemote = (remote: Remote, got: Bar[]) => {
    clearIndicatorCaches()
    demoRef.current = false
    useLayouts.getState().leaveDemo()
    // another symbol always opens at the live edge
    if (remoteRef.current?.id !== remote.id) switchRef.current = null
    remoteRef.current = remote
    setStreamKey(remote.key)
    // reopened on the next start; a window served from the store writes nothing by itself
    void setActiveDataset(remote.key)
    loadingOlderRef.current = false
    setSymbolName(remote.id)
    setActiveName(remote.id)
    initKeyRef.current = null
    rawBarsRef.current = got
    setBaseBars(closeGaps(got))
  }
  // Fetch only the candles after the last stored one, append (merge) and persist. Used on open, on startup and by Live.
  // auto = a timer tick: skipped while the market is closed (nothing new can arrive); opening a symbol always syncs once
  const syncRemote = async (auto = false) => {
    const rem = remoteRef.current
    if (!rem || syncingRef.current === rem) return
    if (auto && symOpenRef.current === false) return
    const last = rawBarsRef.current[rawBarsRef.current.length - 1]?.time
    if (last === undefined) return
    syncingRef.current = rem
    try {
      const fresh = await loadNewer(rem, last)
      if (remoteRef.current !== rem || fresh.length === 0) return
      const all = mergeBars(rawBarsRef.current, fresh, 'merge')
      rawBarsRef.current = all
      // opened at the live edge: go to the new live edge once the newer candles are in
      const vp = viewportRef.current
      const shown = displayBarsRef.current
      if (!vp || shown.length === 0 || vp.right >= shown[shown.length - 1].time) {
        initKeyRef.current = null
      }
      setBaseBars(closeGaps(all))
    } catch {
      // offline or rate limited: keep what is stored
    } finally {
      if (syncingRef.current === rem) syncingRef.current = null
    }
  }
  // Watchlist click: cached symbol = show the stored bars, then fetch only what is newer; new symbol = latest 1000.
  const openRemote = async (id: string) => {
    const remote = makeRemote(id, nativeStep(id, timeframeRef.current))
    if (!remote) return
    const req = ++remoteReqRef.current
    setPending(id)
    try {
      // the repository serves the newest window from the store, or fetches and saves it (one API request)
      // INITIAL_CANDLES candles of the current timeframe, in base-step bars
      const perCandle = Math.max(1, Math.round((timeframeRef.current || 60) / remote.step))
      // an interval change from a panned back view must load back to the saved left candle, else it lands on the oldest loaded one
      const sw = switchRef.current
      const reach =
        sw?.panned && sw.wall !== undefined && remoteRef.current?.id === id
          ? Math.ceil((Date.now() / 1000 - sw.wall) / remote.step) +
            Math.ceil((sw.vp.right - sw.vp.left) / 2 / sw.from) * perCandle +
            50
          : 0
      const got = await openWindow(
        remote,
        Math.min(HISTORY_CHUNK_MAX_BASE, Math.max(INITIAL_CANDLES * perCandle, reach)),
        scriptAnchorRef.current.get(nav.dataKeyOf(id, timeframeRef.current))
      )
      if (req !== remoteReqRef.current || got.length < 2) return
      showRemote(remote, got)
      await syncRemote()
      void refreshDatasets()
    } catch {
      // network error: keep the current chart
    } finally {
      if (req === remoteReqRef.current) setPending(null)
    }
  }
  const removeDataset = async (name: string) => {
    await deleteDataset(name)
    // also drop the per-interval caches of the same symbol
    for (const d of await listDatasets()) {
      if (d.name.startsWith(name + '@') || d.name.startsWith(name + '~'))
        await deleteDataset(d.name)
    }
    await refreshDatasets()
  }
  // Timeframe change on a provider symbol: use the provider's native interval (cached per interval); when the
  // provider lacks it, the largest smaller native interval that divides it is loaded and aggregated.
  useEffect(() => {
    // a symbol still loading wins over the one on screen, so an interval change never drops it
    const rem = remoteRef.current
    const id = pendingRef.current ?? rem?.id
    if (!id) return
    if (rem && rem.id === id && rem.step === nativeStep(id, timeframe)) {
      // already on the right step: drop a request for another interval
      if (pendingRef.current) {
        ++remoteReqRef.current
        setPending(null)
      }
      return
    }
    void openRemote(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeframe])
  // test lab (?demo=true): its panel asks for a case to be opened
  useEffect(() => {
    const onOpen = (e: Event) => {
      // every case runs on 1m, and its end card may open again
      setTimeframe(60)
      timeframeRef.current = 60
      endShownRef.current = ''
      setEndOpenKey('')
      void openRemote((e as CustomEvent<string>).detail)
    }
    window.addEventListener('barsmith:lab-open', onOpen)
    return () => window.removeEventListener('barsmith:lab-open', onOpen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    void refreshDatasets()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // MCP bridge (opt-in): ?mcp=<port>.<token> connects to scripts/mcp-server.cjs; every agent tool call runs in this app (src/mcpTools.ts).
  const symbolRef = useRef(symbolName)
  symbolRef.current = symbolName
  useEffect(() => {
    const spec = new URLSearchParams(window.location.search).get('mcp')
    if (!spec) return
    let stop = () => {}
    let dead = false
    void import('./mcp/mcpBridge').then((m) => {
      if (!dead)
        stop = m.startBridge(spec, {
          getBars: () => baseRef.current,
          getSymbol: () => parseInstrument(symbolRef.current)?.symbol ?? symbolRef.current,
          select: (name) => selectDataset(name)
        })
    })
    return () => {
      dead = true
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const importBars = async (incoming: Bar[], name: string, mode: ImportMode) => {
    const rem = remoteRef.current
    const req = ++remoteReqRef.current
    // a provider chart holds only a window: merge with everything stored for it
    const full = rem && mode !== 'replace' ? await fullHistory(rem) : null
    if (req !== remoteReqRef.current) return
    // the on-screen bars may be newer than the stored ones (forming candle)
    const current = full ? mergeBars(full.bars, rawBarsRef.current, 'merge') : rawBarsRef.current
    const bars = mergeBars(current, incoming, mode)
    clearIndicatorCaches()
    rawBarsRef.current = bars
    remoteRef.current = null
    demoRef.current = false
    useLayouts.getState().leaveDemo()
    setPending(null)
    // the plain symbol, never the instrument id: an import must not overwrite a provider cache
    const label = mode === 'replace' ? name : (parseInstrument(symbolName)?.symbol ?? symbolName)
    void saveDataset(label, bars).then(refreshDatasets)
    setActiveName(label)
    setSymbolName(label)
    initKeyRef.current = null
    setBaseBars(closeGaps(bars))
    setImportOpen(false)
  }
  // Startup: the stored symbol is already shown (bootstrap); append only the candles newer than its last one.
  useEffect(() => {
    void syncRemote()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live feed: while Live is on and a provider symbol is open, poll every 5s for candles after the last stored
  // one (real data, no simulation), append and persist. Disabled during replay.
  useEffect(() => {
    if (!liveMode || replay.active) return
    // while the live socket is up it delivers the candles; polling stays as the fallback when it is down
    const id = window.setInterval(() => {
      if (!streamUpRef.current) void syncRemote(true)
    }, 5000)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMode, replay.active])

  // Live stream of the chart symbol, from whatever its provider declares (DataProvider.live), independent of the Live
  // toggle. Every (re)connect runs syncRemote to fill anything missed meanwhile.
  useEffect(() => {
    // a closed socket reports nothing, so clear the flag or symbols without a stream would never poll
    streamUpRef.current = false
    const rem = remoteRef.current
    // null for providers without a stream, and for daily+ steps of tick feeds (they do not align to a tick bucket)
    const feed = rem ? liveFeed(rem) : null
    if (replay.active || !rem || !feed) return
    // ticks carry no volume or exact OHLC, so a minute poll reconciles the forming bar
    const reconcile = feed.ticks ? window.setInterval(() => void syncRemote(true), 60000) : 0
    let lastFix = 0
    const stop = feed.open(
      () => (remoteRef.current === rem ? rawBarsRef.current : null),
      (next) => {
        rawBarsRef.current = next
        setBaseBars(closeGaps(next))
      },
      () => {
        if (Date.now() - lastFix > 5000) {
          lastFix = Date.now()
          void syncRemote()
        }
      },
      (up) => {
        streamUpRef.current = up
        if (up) void syncRemote()
      }
    )
    return () => {
      window.clearInterval(reconcile)
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamKey, replay.active])

  // Live off: a provider chart without a connected stream still refreshes its forming candle every minute.
  useEffect(() => {
    if (liveMode || replay.active) return
    // aligned to the wall-clock minute change (+0.3 s), so the new candle lands as the countdown ends
    let id = 0
    const tick = () => {
      if (!streamUpRef.current) void syncRemote(true)
      id = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 300)
    }
    id = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 300)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMode, replay.active])

  // Demo feed: moves the last candle and opens a new one every minute, like a live stream.
  useEffect(() => {
    if (!demoRef.current || replay.active) return
    const id = window.setInterval(() => {
      if (!demoRef.current || remoteRef.current) return
      const next = demoTick(rawBarsRef.current)
      rawBarsRef.current = next
      setBaseBars(closeGaps(next))
    }, 700)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay.active])

  // The proxy came up while demo candles are shown: open the real default symbol (the chart dims while it loads).
  const proxyUp = useProxyState().up
  useEffect(() => {
    if (proxyUp !== true || !demoRef.current) return
    const id = market.defaults()[0]
    if (id) void openRemote(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proxyUp])

  usePriceAlerts(baseBars, symbolName)
  // price alerts of other instruments and script indicators watching other instruments (any provider with a stream)
  useWatchAlerts(symbolName, timeframe)

  // Legend metadata (instrument class, market open/closed, source + bar step) from the active provider.
  const [symInfo, setSymInfo] = useState<{
    // the symbol this describes: the previous one stays until the new info arrives
    symbol: string
    label?: string
    kind?: string
    source?: string
    open: boolean | null
  } | null>(null)
  const symOpenRef = useRef<boolean | null>(null)
  symOpenRef.current = symInfo?.symbol === symbolName ? symInfo.open : null
  useEffect(() => {
    const rem = remoteRef.current
    if (!rem) {
      setSymInfo(null)
      return
    }
    let dead = false
    const source = (market.providerName(rem.id) ?? '').split(' ')[0] + ' ' + intervalLabel(rem.step)
    const run = async () => {
      try {
        const i = await market.info(rem.id)
        if (!dead) {
          setSymInfo({
            symbol: rem.id,
            label: i?.label,
            kind: i?.type,
            source,
            open: i?.open ?? null
          })
        }
      } catch {
        if (!dead) setSymInfo({ symbol: rem.id, source, open: null })
      }
    }
    void run()
    // refresh on each wall-clock minute change, so Open/Closed flips on time
    let id = 0
    const tick = () => {
      void run()
      id = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 300)
    }
    id = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 300)
    return () => {
      dead = true
      window.clearTimeout(id)
    }
  }, [symbolName, streamKey])

  // what the legend and the top bar show; symbolName stays the id used for data, alerts and drawings
  const displayName =
    (symInfo?.symbol === symbolName && symInfo.label) || instrumentLabel(symbolName)

  // Replay clock and clamp live in useReplayClock.ts
  useReplayClock(baseBars, baseRef)

  // Full series of the whole data at the current timeframe. Replay steps slice this prefix
  // (replayFeed.ts) instead of re-aggregating the history up to the cursor.
  const aggCacheRef = useRef<{ base: Bar[]; tf: number; series: Bar[] } | null>(null)
  const fullBars = useMemo(() => {
    let series: Bar[]
    if (timeframe === 60) {
      series = baseBars
      aggCacheRef.current = null
    } else {
      const c = aggCacheRef.current
      const n = c ? c.base.length : 0
      // Same history, only the forming bar changed and/or bars were appended: re-aggregate the tail only.
      series =
        c &&
        c.tf === timeframe &&
        n >= 2 &&
        baseBars.length >= n &&
        baseBars[0] === c.base[0] &&
        baseBars[n - 2] === c.base[n - 2]
          ? aggregateTail(c.series, baseBars, n - 1, timeframe)
          : aggregateBars(baseBars, timeframe)
      aggCacheRef.current = { base: baseBars, tf: timeframe, series }
    }
    const out = series.length > 0 ? series : baseBars
    setTimeShiftsFromBars(out)
    return out
  }, [baseBars, timeframe])
  const replayCutRes = useMemo(
    () =>
      replay.active
        ? replayCut(baseBars, fullBars, timeframe, replayCount(baseBars, replay.time))
        : null,
    [baseBars, fullBars, timeframe, replay.active, replay.time]
  )

  const bars: Bar[] = useMemo(
    () => (replayCutRes ? replayCutRes.bars : fullBars),
    [replayCutRes, fullBars]
  )

  const displayBars = bars

  // Stable refs mirroring the latest bars/displayBars. `onViewport` and `clampViewport`
  // read these so their identities survive pans/ticks. A changing identity would tear down
  // and recreate the WebGL renderer on every pointermove (ChartCanvas mounts it in an effect
  // keyed by onViewport) — the #1 cause of "indicator lags while panning" drag stutter.
  const barsRef = useRef(bars)
  barsRef.current = bars

  const displayBarsRef = useRef(displayBars)
  displayBarsRef.current = displayBars

  // Series values are aligned to the END of the data: offset uses the bar count the
  // last script run actually saw, so prepending older history never shifts the plots.
  const scriptBarCount = useStore((s) => s.scriptBarCount)
  const scriptOffset = scriptBarCount
    ? Math.max(0, displayBars.length - scriptBarCount)
    : Math.max(0, Math.floor((displayBars.length - scriptLen) / 500) * 500)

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
          color: 'var(--c-warn)',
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

  // Scripts execute over the latest candles only — never the full history.
  // First bar time of the script window per symbol|interval. The worker's snapshots are index aligned to it, so a
  // revisit reuses it (while it still exists and the window has not grown by more than the slack) and resumes.
  const SCRIPT_ANCHOR_SLACK = 3000
  const scriptAnchorRef = useRef(new Map<string, number>())
  const scriptBars = useMemo(() => {
    let start = Math.max(0, Math.floor((displayBars.length - scriptLen) / 500) * 500)
    if (displayBars.length === 0) return displayBars
    // right after an interval change the bars are still the old step's: they must not replace the saved anchor
    const rem = remoteRef.current
    if (rem && (rem.id !== symbolName || rem.step !== nativeStep(rem.id, timeframe))) {
      return displayBars.slice(start)
    }
    const anchors = scriptAnchorRef.current
    const kept = anchors.get(dataKey)
    if (kept !== undefined) {
      const i = wallBound(displayBars, kept)
      if (
        (displayBars[i]?.rt ?? displayBars[i]?.time) === kept &&
        i <= start &&
        displayBars.length - i <= scriptLen + SCRIPT_ANCHOR_SLACK
      ) {
        start = i
      }
    }
    anchors.delete(dataKey)
    anchors.set(dataKey, displayBars[start].rt ?? displayBars[start].time)
    if (anchors.size > 16) anchors.delete(anchors.keys().next().value as string)
    return displayBars.slice(start)
  }, [displayBars, scriptLen, dataKey, symbolName, timeframe])

  // Indicators run only up to the view's right end plus a margin (quantized so panning does not re-run every frame).
  // At the latest candles the end is the full list, so live ticks behave as before; panning right resumes from the
  // worker's snapshot ring. The console keeps the full scriptBars (its offset assumes data aligned to the end).
  const SCRIPT_END_MARGIN = 500
  const viewRight = viewport?.right
  const runnerEnd = useMemo(() => {
    if (viewRight === undefined || scriptBars.length === 0) return scriptBars.length
    let lo = 0
    let hi = scriptBars.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (scriptBars[mid].time <= viewRight) lo = mid + 1
      else hi = mid
    }
    const end = Math.ceil((lo + SCRIPT_END_MARGIN) / SCRIPT_END_MARGIN) * SCRIPT_END_MARGIN
    return Math.min(end, scriptBars.length)
  }, [scriptBars, viewRight])
  const runnerBars = useMemo(
    () => (runnerEnd >= scriptBars.length ? scriptBars : scriptBars.slice(0, runnerEnd)),
    [scriptBars, runnerEnd]
  )

  const prependOlder = (older: Bar[]) => {
    const all = older.concat(rawBarsRef.current)
    rawBarsRef.current = all
    const closed = closeGaps(all)
    // closeGaps shifts every bar by the gaps before it, so prepending older bars (with nights/weekends) moves all
    // existing bars in chart time. Shift the viewport by the same delta so the view stays on the same candles.
    // Anchor on the bar at the view's left edge (matched by wall-clock time), not on the first bar: a changed median
    // step can move gap boundaries inside the old data, so the first bar's shift is not the shift at the view.
    const oldBars = baseRef.current
    const vpNow = viewportRef.current
    const delta = vpNow ? timeShiftDelta(oldBars, closed, older.length, vpNow.left) : 0
    if (delta !== 0) {
      scrollShiftRef.current += delta
      const pend = pendingLastShiftRef.current
      pendingLastShiftRef.current = {
        bars: barsRef.current,
        d: (pend && pend.bars === barsRef.current ? pend.d : 0) + delta
      }
      // shift the mirrored viewport at once: a wheel/drag frame before the re-render must not write the old view back
      const cur = viewportRef.current
      if (cur) viewportRef.current = { ...cur, left: cur.left + delta, right: cur.right + delta }
      window.dispatchEvent(new CustomEvent('barsmith:time-shift', { detail: delta }))
      setViewport((vp) => (vp ? { ...vp, left: vp.left + delta, right: vp.right + delta } : vp))
    }
    setBaseBars(closed)
  }

  // set-aside saved candles older than the chart, offered once the provider has no more
  const [hasSaved, setHasSaved] = useState(false)
  // where shown saved candles meet the chart: the wall-clock time of the first bar after the gap
  const [seams, setSeams] = useState<Array<{ key: string; time: number }>>([])
  // chart time of that bar (null while the saved candles are not on screen)
  const seamsAt = useMemo(() => {
    const out: Array<{ time: number; at: number }> = []
    for (const s of seams) {
      if (s.key !== remoteRef.current?.key) continue
      const i = rawBarsRef.current.findIndex((b) => b.time === s.time)
      const at = i > 0 ? baseBars[i]?.time : undefined
      if (at !== undefined) out.push({ time: s.time, at })
    }
    return out
  }, [seams, baseBars])
  useEffect(() => {
    const rem = remoteRef.current
    const first = rawBarsRef.current[0]?.time
    setHasSaved(false)
    if (!rem?.done || first === undefined) return
    let dead = false
    void archived(rem.key, first).then((block) => {
      if (!dead) setHasSaved(!!block)
    })
    return () => {
      dead = true
    }
  }, [baseBars, olderTick])
  const showSaved = async () => {
    const rem = remoteRef.current
    const first = rawBarsRef.current[0]?.time
    if (!rem || first === undefined) return
    const older = await savedOlder(rem.key, first)
    const room = HISTORY_MAX_BARS - rawBarsRef.current.length
    if (remoteRef.current !== rem || rawBarsRef.current[0]?.time !== first) return
    if (older.length === 0 || room <= 0) return
    prependOlder(older.slice(-room))
    // one per gap; the same seam shown again after a reload of the symbol is not listed twice
    setSeams((all) => [
      ...all.filter((s) => s.key !== rem.key || s.time !== first),
      { key: rem.key, time: first }
    ])
    setEndOpenKey('')
  }

  // the test lab's auto run shows the saved candles itself
  const showSavedRef = useRef(showSaved)
  showSavedRef.current = showSaved
  useEffect(() => {
    const onSaved = () => void showSavedRef.current()
    window.addEventListener('barsmith:lab-saved', onSaved)
    return () => window.removeEventListener('barsmith:lab-saved', onSaved)
  }, [])

  // Provider data: same rule as above (near the start, or fewer than LATEST_BARS candles), but the
  // older chunk of LATEST_BARS (1000) candles comes from the provider. Stops when the provider has no more.
  useEffect(() => {
    const rem = remoteRef.current
    if (!rem || rem.done || loadingOlderRef.current || baseBars.length === 0) return
    if (baseBars.length >= HISTORY_MAX_BARS) return
    if (rem.retryAt && Date.now() < rem.retryAt) return
    // during an interval switch the old remote is still on screen: paging it with the new timeframe's chunk size would
    // fetch the whole new range at the old interval (1m bars for a 1d view)
    if (pendingRef.current || rem.step !== nativeStep(rem.id, timeframe)) return
    // a freshly shown symbol still has the previous symbol's viewport (other provider = other time range), which would
    // read as 'near the start' and fetch an older chunk; wait until the init effect has fitted the new view
    if (initKeyRef.current === null) return
    const chunk = Math.min(
      HISTORY_CHUNK_MAX_BASE,
      LATEST_BARS * Math.max(1, Math.round((timeframe || 60) / rem.step))
    )
    let nearStart = false
    if (viewport) nearStart = viewport.left < baseBars[0].time + (viewport.right - viewport.left)
    if (!(bars.length < LATEST_BARS || nearStart)) return
    const first = rawBarsRef.current[0]?.time
    if (first === undefined) return
    loadingOlderRef.current = true
    let grew = false
    void loadOlder(rem, first, chunk)
      .then((got) => {
        // never prepend a bar at or after the first stored one (a provider overshoot would duplicate timestamps)
        const older = got.bars.filter((b) => b.time < first)
        if (remoteRef.current !== rem) return
        rem.misses = older.length === 0 ? (rem.misses ?? 0) + 1 : 0
        if (got.end || rem.misses >= 3) {
          rem.done = true
          rem.end = got.end ?? 'start'
        }
        if (older.length === 0) {
          // a temporary provider gap also answers empty: ask again after a pause
          rem.retryAt = Date.now() + 30000
          if (rem.done) setOlderTick((t) => t + 1)
          else window.setTimeout(() => setOlderTick((t) => t + 1), 30000)
          return
        }
        prependOlder(older)
        grew = true
      })
      .catch(() => {})
      .finally(() => {
        loadingOlderRef.current = false
        if (grew) setOlderTick((t) => t + 1)
      })
  }, [viewport, baseBars, bars.length, timeframe, olderTick])

  // Tell the user once per symbol and step when the view reaches the oldest candle that can be loaded.
  useEffect(() => {
    const rem = remoteRef.current
    if (!rem || !viewport || baseBars.length === 0 || initKeyRef.current === null) return
    const capped = baseBars.length >= HISTORY_MAX_BARS
    if (!(rem.done || capped) || viewport.left >= baseBars[0].time) return
    if (endShownRef.current === rem.key) return
    endShownRef.current = rem.key
    setEndOpenKey(rem.key)
  }, [viewport, baseBars, olderTick])

  // Growing the script window so indicator values cover every bar the viewport shows.
  useEffect(() => {
    if (!viewport || displayBars.length === 0 || scriptOffset === 0) return
    if (scriptLen >= SCRIPT_CAP_BARS) return
    let lo = 0
    let hi = displayBars.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (displayBars[mid].time < viewport.left) lo = mid + 1
      else hi = mid
    }
    const needed = displayBars.length - lo + 500
    if (needed > scriptLen) {
      setScriptLen(Math.min(SCRIPT_CAP_BARS, Math.ceil(needed / 4000) * 4000))
    }
  }, [viewport, displayBars, scriptOffset, scriptLen])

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

  // Start zoomed into the most recent candles so the chart shows real candle
  // bodies instead of a virtualized line drawn across the whole 100k-bar history.
  // Only re-initialised on first load and when the timeframe changes: live ticks
  // mutate `bars` every second and must never move or resize the user's view.
  const initKeyRef = useRef<number | null>(null)
  // set by an interval change of the open symbol: the view as it was, and whether it was panned back from the newest candle
  // wall-clock time of the candle at the center of the view (chart time differs between intervals)
  const switchRef = useRef<{
    vp: Viewport
    from: number
    panned: boolean
    wall?: number
  } | null>(null)
  useEffect(() => {
    if (bars.length === 0) return
    if (initKeyRef.current === timeframe) return
    // the new interval's data is still loading: keep the switch until it is on screen
    if (switchRef.current && pendingRef.current) return
    initKeyRef.current = timeframe
    const sw = switchRef.current
    switchRef.current = null
    // always the live edge; the only exception is an interval change of the current symbol from a panned back view,
    // and only with the keep-left-edge setting on
    if (useStore.getState().keepLeftEdge && sw && sw.panned && sw.from !== timeframe) {
      const span = (sw.vp.right - sw.vp.left) * (timeframe / sw.from)
      // the candle of the new interval that holds the saved center candle's time
      const raw = rawBarsRef.current
      let mid = (sw.vp.left + sw.vp.right) / 2
      if (sw.wall !== undefined && raw.length > 0 && raw.length === baseBars.length) {
        const ct = baseBars[Math.min(lowerBound(raw, sw.wall), raw.length - 1)].time
        let di = lowerBound(displayBars, ct)
        if (displayBars[di]?.time !== ct) di--
        mid = displayBars[Math.max(0, di)].time
      }
      setViewport(viewportForWindow(displayBars, mid - span / 2, mid + span / 2))
      return
    }
    const n = displayBars.length
    const lastTime = bars[bars.length - 1].time
    const step = n > 1 ? displayBars[n - 1].time - displayBars[n - 2].time : timeframe || 60
    const width = chartAreaRef.current?.clientWidth || window.innerWidth
    // New chart (first load / timeframe change): fit INITIAL_FIT_BAR_PX per bar across the chart width
    // with the newest bar at the right margin, and price auto-fit on.
    priceAutoFitRef.current = true
    setPriceAutoFit(true)
    if (step > 0 && width > 0) {
      const span = (width / INITIAL_FIT_BAR_PX) * step
      const keep = Math.min(
        0.99,
        Math.max(0.5, 1 - useStore.getState().canvasSettings.marginRight / 100)
      )
      const left = lastTime - span * keep
      setViewport(viewportForWindow(displayBars, left, left + span))
      return
    }
    const firstTime = bars[Math.max(0, bars.length - INITIAL_VISIBLE_BARS)].time
    // Leave the right margin (% of the window) empty to the right of the last candle.
    const m = Math.min(0.5, Math.max(0, useStore.getState().canvasSettings.marginRight / 100))
    const right = firstTime + (lastTime - firstTime) / (1 - m)
    setViewport(viewportForWindow(displayBars, firstTime, right))
  }, [bars, timeframe])

  const barSec =
    timeframe ||
    (displayBars.length > 1
      ? displayBars[displayBars.length - 1].time - displayBars[displayBars.length - 2].time
      : 60)

  const timeAxisRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<{
    ctx: CanvasRenderingContext2D | null
    key: string
    widths: Map<string, number>
  } | null>(null)
  profStart('xTicks')
  const xTicks = useMemo(() => {
    const vp = viewport
    if (!vp) return []
    profStart('xT:style')
    const axis = timeAxisRef.current
    const w = axis?.clientWidth || (chartAreaRef.current?.clientWidth || window.innerWidth) - 80
    const family = getComputedStyle(axis ?? document.body).fontFamily
    const size = canvasSettings.textSize
    const m = (measureRef.current ??= {
      ctx: document.createElement('canvas').getContext('2d'),
      key: '',
      widths: new Map()
    })
    profEnd('xT:style')
    const key = `${size}|${family}`
    if (m.key !== key) {
      m.key = key
      m.widths.clear()
    }
    return axisTicks(displayBars, vp.left, vp.right, w, barSec, (label, major) => {
      if (!m.ctx) return label.length * size * 0.6
      const ck = (major ? 'b' : 'n') + label
      let width = m.widths.get(ck)
      if (width === undefined) {
        m.ctx.font = `${major ? 600 : 400} ${size}px ${family}`
        width = m.ctx.measureText(label).width
        m.widths.set(ck, width)
      }
      return width
    })
  }, [viewport?.left, viewport?.right, displayBars, barSec, canvasSettings])
  profEnd('xTicks')
  const gridX = useMemo(() => xTicks.map((k) => k.t), [xTicks])

  const gridY = useMemo(() => {
    const vp = viewport
    if (!vp) return []
    const h = chartAreaRef.current?.clientHeight || window.innerHeight
    const step = niceStep(vp.top - vp.bottom, Math.max(4, Math.min(16, Math.floor(h / 40))))
    const out: number[] = []
    if (!Number.isFinite(step) || step <= 0) return out
    const first = Math.ceil(vp.bottom / step)
    for (let n = 0; n < 200 && (first + n) * step <= vp.top; n++) out.push((first + n) * step)
    return out
  }, [viewport])

  // Price axis width fits its widest label (grid ticks + last price) instead of a fixed 80px.
  profStart('priceAxisW')
  const priceAxisW = useMemo(() => {
    const labels = gridY.map((v) => formatPrice(v))
    const last = displayBars[displayBars.length - 1]
    if (last) labels.push(formatPrice(last.close))
    // Measure real text width (digits and separators differ), then add padding on both sides.
    // Reuse one shared context — creating one per pan/zoom is pure GC churn.
    const ctx = (priceMeasureCtx ??= document.createElement('canvas').getContext('2d'))
    if (!ctx) return 80
    if (bodyFontKey !== canvasSettings.textSize) {
      bodyFontKey = canvasSettings.textSize
      bodyFont = getComputedStyle(document.body).fontFamily
    }
    ctx.font = canvasSettings.textSize + 'px ' + bodyFont
    let widest = 0
    for (const s of labels) widest = Math.max(widest, ctx.measureText(s).width)
    return Math.max(44, Math.ceil(widest) + 18)
  }, [gridY, displayBars, canvasSettings.textSize, canvasSettings.precision])
  profEnd('priceAxisW')

  const clampViewport = useCallback((vp: Viewport): Viewport => {
    const b = barsRef.current
    // old bars still in barsRef (identity check, so it stops applying the moment the new bars render)
    const pend = pendingLastShiftRef.current
    const rem = remoteRef.current
    // while older history can still load, at most 20% of the window stays empty left of the first candle
    const waiting = rem !== null && !rem.done && baseRef.current.length < HISTORY_MAX_BARS
    return clampViewportToBars(vp, b, pend && pend.bars === b ? pend.d : 0, waiting)
  }, [])

  const viewportRef = useRef<Viewport | null>(null)
  viewportRef.current = viewport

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

  const onViewport = useCallback(
    (vp: Viewport, opts?: { priceShift?: number }) => {
      if (barsRef.current.length === 0) {
        setViewport(vp)
        return
      }
      const clamped = clampViewport(vp)
      const cur = viewportRef.current
      // Sticky price auto-fit: while active, a pure time pan (top/bottom
      // unchanged, e.g. arrow keys) re-fits the price range to the newly
      // visible candles. Manual price gestures change top/bottom and land
      // here with auto-fit already released by onManualStart.
      if (priceAutoFitRef.current && cur) {
        const refit = () =>
          setViewport(viewportForWindow(displayBarsRef.current, clamped.left, clamped.right))
        const shift = opts?.priceShift
        if (shift !== undefined) {
          // Grab-drag: judge the cumulative vertical offset against the auto-fit range of the NEW
          // time window. AUTO stays on (and keeps re-fitting) until the visible highest high or
          // lowest low would touch or leave the view; then it is released at that exact position.
          const bs = displayBarsRef.current
          const fit = viewportForWindow(bs, clamped.left, clamped.right)
          // the chart never goes below price 0
          const down = Math.max(shift, -fit.bottom)
          const cand = { ...fit, top: fit.top + down, bottom: fit.bottom + down }
          const { start, end } = visibleWindow(bs, clamped.left, clamped.right)
          if (start >= end) {
            setViewport(fit)
            return
          }
          const { min, max } = priceRangeIn(bs, start, end)
          if (max < cand.top && min > cand.bottom) {
            setViewport(fit)
            return
          }
          priceAutoFitRef.current = false
          setPriceAutoFit(false)
          setViewport(cand)
          return
        }
        if (
          Math.abs(clamped.top - cur.top) < 1e-9 &&
          Math.abs(clamped.bottom - cur.bottom) < 1e-9
        ) {
          refit()
          return
        }
        priceAutoFitRef.current = false
        setPriceAutoFit(false)
      }
      setViewport(clamped)
    },
    [clampViewport]
  )

  const addIndicator = useStore((s) => s.addIndicator)

  const enableAutoFit = useCallback(() => {
    priceAutoFitRef.current = true
    setPriceAutoFit(true)
  }, [])

  const disableAutoFit = useCallback(() => {
    priceAutoFitRef.current = false
    setPriceAutoFit(false)
  }, [])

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
  const openTrade = useStore((s) => s.openTrade)
  const tradeOverlayTrades = useMemo(
    () => (openTrade ? [...trades, openTrade] : trades),
    [trades, openTrade]
  )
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
    onReportStart: () => setStrategyOpen(true)
  })

  // Navigator: start a paused replay at the given chart time (clamped to the loaded data).
  const replayFrom = useCallback(
    (t: number) => {
      if (displayBars.length === 0) return
      const first = displayBars[0].time
      const last = displayBars[displayBars.length - 1].time
      const t0 = Math.min(last, Math.max(first, t))
      useStore
        .getState()
        .setReplay({ picking: false, active: true, playing: false, start: t0, time: t0 })
    },
    [displayBars]
  )

  // Centre the view on a label; top/bottom pass through unchanged so sticky AUTO re-fits price.
  const goToLabel = useCallback(
    (t: number) => {
      const vp = viewportRef.current
      if (!vp) return
      const span = vp.right - vp.left
      // Navigating turns price AUTO on (ref is set synchronously, so onViewport re-fits price).
      enableAutoFit()
      glideRef.current(t - span / 2)
    },
    [enableAutoFit]
  )

  // Strategy report: jump to a trade (entry..exit with padding) or replay it from just before entry.
  const focusTrade = useCallback(
    (t: TradeUi) => {
      const a = barTime(t.entryBar)
      const b = barTime(t.exitBar)
      const vp = viewportRef.current
      if (a === null || b === null || !vp) return
      const pad = Math.max((timeframe || 60) * 10, (b - a) * 0.5)
      enableAutoFit()
      onViewport({ ...vp, left: a - pad, right: b + pad })
    },
    [barTime, scriptOffset, timeframe, enableAutoFit, onViewport]
  )
  const replayTrade = useCallback(
    (t: TradeUi) => {
      const a = barTime(t.entryBar)
      if (a === null) return
      const t0 = Math.max(displayBars[0]?.time ?? a, a - (timeframe || 60) * 15)
      useStore
        .getState()
        .setReplay({ picking: false, active: true, playing: false, start: t0, time: t0 })
    },
    [barTime, scriptOffset, timeframe, displayBars]
  )

  // Double-click auto-fit (per-axis, independent):
  // - Price axis: always re-fit the price range to the visible candles'
  //   highest high / lowest low, padded on top and bottom, so both stay in
  //   view with breathing room. Never changes the time window.
  // - Time axis: resize the window so each bar gets FIT_BAR_PX whole pixels (body + gap),
  //   filling the chart width with as many bars as fit; the newest bar sits at the right margin.
  // Time-axis double-click: exact integer px per bar (body + small gap) so candles stay crisp.
  const FIT_BAR_PX = 5.75

  const onFitPrice = useCallback(() => {
    if (!viewport || displayBars.length === 0) return
    const { start, end } = visibleWindow(displayBars, viewport.left, viewport.right)
    if (start >= end) return
    setViewport(viewportForWindow(displayBars, viewport.left, viewport.right))
    priceAutoFitRef.current = true
    setPriceAutoFit(true)
  }, [viewport, displayBars])

  const onFitTime = useCallback(
    (xFrac = 1) => {
      if (!viewport || displayBars.length === 0) return
      const { start, end } = visibleWindow(displayBars, viewport.left, viewport.right)
      if (start >= end) return
      const n = displayBars.length
      const step = n > 1 ? displayBars[n - 1].time - displayBars[n - 2].time : timeframe || 60
      if (!(step > 0)) return
      const width = chartAreaRef.current?.clientWidth || window.innerWidth
      const span = (width / FIT_BAR_PX) * step
      // The double-clicked time becomes the centre of the new view.
      const clickT = viewport.left + xFrac * (viewport.right - viewport.left)
      const left = clickT - span / 2
      onViewport({ ...viewport, left, right: left + span })
    },
    [viewport, displayBars, timeframe, onViewport]
  )
  const onCrosshair = useCallback(
    (info: { time: number; price: number } | null) => setCrosshair(info),
    []
  )
  const onEditAlerts = useCallback(() => {
    setWatchlistOpen(false)
    setObjectsOpen(false)
    setAlertsOpen(true)
  }, [])

  // Keep the pan loop pointed at the latest viewport/step/timeframe so its
  // rAF callbacks never race React's render commit.
  panStateRef.current = { viewport, panStep, timeframe, onViewport }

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
  useEffect(() => {
    if (watchlistOpen || objectsOpen || alertsOpen || journalOpen) setAccountsOpen(false)
  }, [watchlistOpen, objectsOpen, alertsOpen, journalOpen])
  // the order panel shares the side column: opening it closes the other panels and the reverse
  const orderOpen = useTrading((s) => s.draft?.sym === symbolName)
  const [orderDock, setOrderDock] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!orderOpen) return
    setWatchlistOpen(false)
    setObjectsOpen(false)
    setAlertsOpen(false)
    setJournalOpen(false)
  }, [orderOpen])
  useEffect(() => {
    if (watchlistOpen || objectsOpen || alertsOpen || journalOpen)
      useTrading.getState().setDraft(null)
  }, [watchlistOpen, objectsOpen, alertsOpen, journalOpen])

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

  const rail = {
    symbol: symbolName,
    watchlistOpen: watchlistOpen,
    alertsOpen: alertsOpen,
    journalOpen: journalOpen,
    onToggleJournal: () => {
      setWatchlistOpen(false)
      setObjectsOpen(false)
      setAlertsOpen(false)
      setJournalOpen((v) => !v)
    },
    strategyOpen: strategyOpen,
    onToggleStrategy: () => setStrategyOpen((v) => !v),
    objectsOpen: objectsOpen,
    consoleOpen: consoleOpen,
    onToggleWatchlist: () => {
      setAlertsOpen(false)
      setObjectsOpen(false)
      setJournalOpen(false)
      setWatchlistOpen((v) => !v)
    },
    onToggleAlerts: () => {
      setWatchlistOpen(false)
      setObjectsOpen(false)
      setJournalOpen(false)
      setAlertsOpen((v) => !v)
    },
    mcpOpen: mcpOpen,
    onToggleMcp: () => setMcpOpen((v) => !v),
    onToggleObjects: () => {
      setWatchlistOpen(false)
      setAlertsOpen(false)
      setJournalOpen(false)
      setObjectsOpen((v) => !v)
    },
    accountsOpen: accountsOpen,
    onToggleAccounts: () => {
      setWatchlistOpen(false)
      setObjectsOpen(false)
      setAlertsOpen(false)
      setJournalOpen(false)
      // from the order panel this goes back to the accounts
      if (orderOpen) {
        useTrading.getState().setDraft(null)
        setAccountsOpen(true)
      } else setAccountsOpen((v) => !v)
    },
    orderOpen: orderOpen,
    onToggleConsole: () => setConsoleOpen((v) => !v)
  }
  const panelTitle = consoleOpen
    ? 'Script editor'
    : strategyOpen
      ? 'Strategy report'
      : mcpOpen
        ? 'MCP'
        : orderOpen
          ? 'Order panel'
          : accountsOpen
            ? 'Accounts'
            : watchlistOpen
              ? 'Watchlist'
              : alertsOpen
                ? 'Alerts'
                : objectsOpen
                  ? 'Object tree'
                  : journalOpen
                    ? 'Journal'
                    : ''
  const closePanels = () => {
    setWatchlistOpen(false)
    setObjectsOpen(false)
    setAlertsOpen(false)
    setAccountsOpen(false)
    setJournalOpen(false)
    setStrategyOpen(false)
    setConsoleOpen(false)
    setMcpOpen(false)
    useTrading.getState().setDraft(null)
  }

  return (
    <div
      className="flex h-screen flex-col overflow-hidden bg-[color:var(--c-bg)] text-[color:var(--c-fg)] max-md:h-dvh max-md:pt-[env(safe-area-inset-top)]"
      style={
        {
          '--axis-fs': canvasSettings.textSize + 'px',
          '--axis-fg': canvasSettings.textColor,
          '--price-w': priceAxisW + 'px',
          '--console-w': consoleW + 'px'
        } as React.CSSProperties
      }
    >
      <Shortcuts timeframe={timeframe} onTimeframe={changeTimeframe} />
      <SyncDialog />
      {!fullscreen && panelTitle && (
        <div
          aria-hidden="true"
          className="fixed inset-x-0 inset-y-0 z-[44] md:hidden"
          onClick={closePanels}
        />
      )}
      {!fullscreen && panelTitle && (
        <div className="fixed inset-x-0 bottom-[calc(55dvh+env(safe-area-inset-bottom))] z-[49] flex h-10 items-center justify-between rounded-t-2xl border-t border-[color:var(--c-border)] bg-[color:var(--c-bg)] px-3 shadow-[0_-8px_24px_rgba(0,0,0,0.35)] md:hidden">
          <span className="text-sm font-semibold text-[color:var(--c-strong)]">{panelTitle}</span>
          <button
            type="button"
            aria-label="Close panel"
            onClick={closePanels}
            className="flex h-9 w-9 items-center justify-center rounded-md text-[color:var(--c-fg2)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)]"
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
        <main className="relative flex min-w-0 flex-1 flex-col max-md:order-1 max-md:min-h-0">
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
                    displayBars.length > 0 &&
                    viewport.right < displayBars[displayBars.length - 1].time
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
                    {/* dims at once on a symbol or interval change; below the legend (z-30) */}
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 z-20 bg-[color:var(--c-bg)]"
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
                      <div className="absolute bottom-2 right-[calc(var(--price-w)+32px)] z-20">
                        <button
                          type="button"
                          onClick={() => scrollLatestRef.current()}
                          aria-label="Scroll to the most recent bar"
                          className="flex h-9 w-9 items-center justify-center rounded-md bg-[color:var(--c-bg)]/90 text-[color:var(--c-fg)] ring-1 ring-[color:var(--c-border)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-strong)]"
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
                    className="absolute bottom-0 right-0 top-0 w-[var(--price-w)] cursor-ns-resize select-none border-l border-[color:var(--c-border)] bg-[color:var(--c-bg)]"
                    onFit={onFitPrice}
                  >
                    <>
                      <SceneRegionEl
                        name="price"
                        className="pointer-events-none absolute inset-0"
                      />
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
                        onToggle={(open) =>
                          setEndOpenKey(open ? (remoteRef.current?.key ?? '') : '')
                        }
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
                  className="absolute bottom-0 left-0 right-[var(--price-w)] h-6 cursor-ew-resize select-none border-t border-[color:var(--c-border)] bg-[color:var(--c-bg)]"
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
                </AxisBar>
                <div className="absolute bottom-0 right-0 z-30 flex h-6 w-[var(--price-w)] items-center justify-center gap-0.5 border-l border-t border-[color:var(--c-border)] bg-[color:var(--c-bg)]">
                  <button
                    type="button"
                    title={
                      priceAutoFit ? 'Auto-fit price: on (click to turn off)' : 'Auto-fit price'
                    }
                    onClick={() => (priceAutoFit ? disableAutoFit() : onFitPrice())}
                    className={
                      'flex h-5 w-5 items-center justify-center rounded-md hover:bg-[color:var(--c-border)] ' +
                      (priceAutoFit
                        ? '!text-[color:var(--c-accent)] bg-[color:var(--c-accent)]/15 hover:bg-[color:var(--c-accent)]/25'
                        : 'hover:text-[color:var(--c-fg)]')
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
                    className="flex h-5 w-5 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]"
                  >
                    <Icon name="settings" size={14} className="text-[color:var(--c-fg2)]" />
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
            'relative flex shrink-0 flex-col border-s border-[color:var(--c-border)] bg-[color:var(--c-bg)] max-md:fixed max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:z-[48] max-md:h-[calc(55dvh+env(safe-area-inset-bottom))] max-md:pb-[env(safe-area-inset-bottom)] max-md:w-full max-md:border-s-0 max-md:border-t ' +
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
              className="absolute left-0 top-0 z-20 h-full w-1.5 -translate-x-1/2 cursor-col-resize touch-none hover:bg-[color:var(--c-accent)]"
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
            <div
              className={
                'flex min-h-0 w-full flex-col ' +
                (consoleOpen
                  ? 'max-h-96 shrink-0 border-t border-[color:var(--c-border)]'
                  : 'flex-1')
              }
            >
              <AccountPanel symbol={symbolName} chartKey={chartKey} onGo={onGoOrder} />
            </div>
          )}
          {(watchlistOpen || objectsOpen || alertsOpen || journalOpen) && (
            <div
              className={
                'flex min-h-0 w-full flex-col ' +
                (consoleOpen
                  ? 'max-h-64 shrink-0 border-t border-[color:var(--c-border)]'
                  : 'flex-1')
              }
            >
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

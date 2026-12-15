import { GHOST_BTN } from './Field'
import { Popup, PopupEmpty, PopupHeader, PopupItem } from './Popup'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../state/store'
import type { FillUi, TradeUi } from '../state/store'
import type { Bar } from '@barsmith/chart-engine'
import type { InputDef, SeriesData } from '@barsmith/lang'
import { ScriptHistory } from './ScriptHistory'
import { ConfirmDialog } from './ConfirmDialog'
import { ScriptEditor } from './ScriptEditor'
import { addVersion, loadAllVersions } from '../state/scriptHistory'
import { instrumentLabel, market } from '@barsmith/data-adapters'
import { Icon } from './Icon'
import { local } from '../data'
import { exportScripts, importScripts } from '../script/scriptTransfer'
import { PARTIAL_WARMUP, STATEFUL_RE, mergePartial } from '../script/scriptMergePartial'
import type { ScriptResult } from '../script/scriptMergePartial'

/**
 * SmithScript editor + execution console.
 *
 * Scripts run inside a dedicated Web Worker so long loops never block the UI
 * thread. The worker is created lazily on mount and recreated when the user
 * hits Stop (terminating the worker aborts the in-flight script).
 */
// Elapsed time with at most three digits: 123ms, 1.23s, 12.3s, 123s.
function fmtElapsed(ms: number): string {
  if (ms < 1000) return Math.min(999, Math.round(ms)) + 'ms'
  const s = ms / 1000
  return (s < 10 ? s.toFixed(2) : s < 100 ? s.toFixed(1) : String(Math.round(s))) + 's'
}

/** Owns the script subscription so typing re-renders only the editor, not the whole console panel. */
function EditorBinding({ onRun }: { onRun: () => void }) {
  const script = useStore((s) => s.script)
  const setScript = useStore((s) => s.setScript)
  return <ScriptEditor value={script} onChange={setScript} onRun={onRun} />
}

interface ConsolePanelProps {
  bars: Bar[]
}

export function ConsolePanel({ bars }: ConsolePanelProps) {
  const setScript = useStore((s) => s.setScript)
  const consoleLines = useStore((s) => s.consoleLines)
  const appendConsole = useStore((s) => s.appendConsole)
  const appendConsoleMany = useStore((s) => s.appendConsoleMany)
  const clearConsole = useStore((s) => s.clearConsole)
  const running = useStore((s) => s.running)
  const setRunning = useStore((s) => s.setRunning)
  const setHlines = useStore((s) => s.setHlines)
  const setSeries = useStore((s) => s.setSeries)
  const setBgcolors = useStore((s) => s.setBgcolors)
  const setFills = useStore((s) => s.setFills)
  const setAlerts = useStore((s) => s.setAlerts)
  const setTrades = useStore((s) => s.setTrades)
  const setOpenTrade = useStore((s) => s.setOpenTrade)
  const setShapes = useStore((s) => s.setShapes)
  const setDraws = useStore((s) => s.setDraws)
  const setScriptOverlay = useStore((s) => s.setScriptOverlay)
  const inputDefs = useStore((s) => s.inputDefs)
  const setInputDefs = useStore((s) => s.setInputDefs)
  const inputValues = useStore((s) => s.inputValues)
  const liveMode = useStore((s) => s.liveMode)
  const setLiveMode = useStore((s) => s.setLiveMode)
  const runRef = useRef<() => void>(() => {})
  const attachRef = useRef<() => void>(() => {})
  const pendingRef = useRef(false)
  const firstInputs = useRef(true)
  // Auto re-runs (live, replay, inputs, history) only happen after the user ran the script once.
  const hasRun = useRef(false)

  const workerRef = useRef<Worker | null>(null)
  const startTimeRef = useRef(0)
  const ranLenRef = useRef(0)
  const lastRunRef = useRef<{
    len: number
    first: number
    last: number
    key: string
    msg: ScriptResult
  } | null>(null)
  const runInfoRef = useRef<{ len: number; first: number; last: number; key: string } | null>(null)
  const partialRef = useRef<{ k: number; w: number } | null>(null)
  const outputRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState('idle')

  const setSettingsOpen = useStore((s) => s.setSettingsOpen)

  // The script sees a flat candle series; the UI slices it to the latest
  // 5000 bars before passing it down.
  const seriesData = useMemo<SeriesData>(() => {
    const n = bars.length
    const time = new Float64Array(n)
    const open = new Float64Array(n)
    const high = new Float64Array(n)
    const low = new Float64Array(n)
    const close = new Float64Array(n)
    const volume = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      const b = bars[i]
      time[i] = b.rt ?? b.time
      open[i] = b.open
      high[i] = b.high
      low[i] = b.low
      close[i] = b.close
      volume[i] = b.volume ?? 0
    }
    return { time, open, high, low, close, volume }
  }, [bars])

  const createWorker = () => {
    const worker = new Worker(new URL('../workers/smithscript.worker.ts', import.meta.url), {
      type: 'module'
    })
    worker.onmessage = (e: MessageEvent<ScriptResult>) => {
      setRunning(false)
      const elapsed = fmtElapsed(performance.now() - startTimeRef.current)
      let msg = e.data
      const part = partialRef.current
      partialRef.current = null
      if (msg.ok && part) {
        const prev = lastRunRef.current?.msg
        const merged = prev ? mergePartial(prev, msg, part.k, part.w) : null
        if (!merged) {
          // cannot stitch safely: fall back to a full run
          lastRunRef.current = null
          setStatus('re-running…')
          window.setTimeout(() => runRef.current(), 50)
          return
        }
        msg = merged
      }
      if (msg.ok) {
        hasRun.current = true
        if (runInfoRef.current) lastRunRef.current = { ...runInfoRef.current, msg }
        if (msg.output) {
          appendConsoleMany(msg.output)
        }
        setHlines(msg.hlines ?? [])
        setBgcolors(msg.bgcolors ?? [])
        setFills(msg.fills ?? [])
        setAlerts(msg.alerts ?? [])
        {
          const op = msg.openPos
          const lastBar = bars[bars.length - 1]
          if (op && lastBar) {
            setOpenTrade({
              id: op.id,
              dir: op.dir,
              qty: op.qty,
              entryBar: op.entryBar,
              entryPrice: op.entryPrice,
              exitBar: bars.length - 1,
              exitPrice: lastBar.close,
              pnl: (lastBar.close - op.entryPrice) * op.dir * op.qty,
              open: true
            })
          } else setOpenTrade(null)
        }
        setTrades(msg.trades ?? [])
        if (msg.trades && msg.trades.length > 0) {
          const net = msg.trades.reduce((a, t) => a + t.pnl, 0)
          const wins = msg.trades.filter((t) => t.pnl > 0).length
          appendConsole(
            `trades: ${msg.trades.length}, net pnl ${net.toFixed(2)}, win rate ${((wins / msg.trades.length) * 100).toFixed(1)}%`
          )
        }
        setShapes(msg.shapes ?? [])
        setDraws(msg.draws ?? [])
        setScriptOverlay(msg.overlay ?? true)
        // alert markers refresh with every run
        if (msg.alerts && msg.alerts.length > 0) {
          const last = msg.alerts[msg.alerts.length - 1]
          appendConsole(`alerts: ${msg.alerts.length} (last: '${last.title}' at bar ${last.bar})`)
        }
        setSeries(msg.series ?? [])
        useStore.getState().setScriptBarCount(ranLenRef.current)
        setInputDefs(msg.inputs ?? [])
        setStatus(elapsed)
        // Run = add to chart: the successful script becomes (or updates) a chart indicator.
        attachRef.current()
      } else {
        appendConsole('Error: ' + (msg.error ?? 'unknown error'))
        setStatus('err ' + elapsed)
      }
      if (pendingRef.current) {
        pendingRef.current = false
        runRef.current()
      }
    }
    worker.onmessageerror = () => {
      setRunning(false)
      appendConsole('Worker error: result could not be received')
      setStatus('failed')
    }
    worker.onerror = (e) => {
      setRunning(false)
      appendConsole(
        'Worker error: ' + (e.message || 'worker failed to load') + ' ' + (e.filename ?? '')
      )
      setStatus('failed')
    }
    return worker
  }

  // Mount the worker once for the lifetime of the panel.
  useEffect(() => {
    setRunning(false)
    const worker = createWorker()
    workerRef.current = worker
    return () => {
      worker.terminate()
      workerRef.current = null
      setRunning(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the output pane scrolled to the newest lines.
  useEffect(() => {
    const el = outputRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [consoleLines])

  const runScript = () => {
    const w = workerRef.current
    if (!w) return
    if (running) {
      pendingRef.current = true
      return
    }
    clearConsole()
    // Keep the previous plots on screen while live/replay re-runs so the indicator never blanks.
    if (!liveMode && !useStore.getState().replay.active) {
      setHlines([])
    }
    startTimeRef.current = performance.now()
    setRunning(true)
    setStatus('running…')
    ranLenRef.current = bars.length
    const script = useStore.getState().script
    const key = script + '\u0000' + JSON.stringify(inputValues)
    const prev = lastRunRef.current
    const k = prev ? bars.length - prev.len : 0
    const canPartial =
      !!prev &&
      !liveMode &&
      !STATEFUL_RE.test(script) &&
      prev.key === key &&
      k > 0 &&
      prev.len > PARTIAL_WARMUP &&
      k + PARTIAL_WARMUP < bars.length &&
      bars[bars.length - 1].time === prev.last &&
      bars[bars.length - prev.len].time === prev.first &&
      !prev.msg.draws?.length &&
      !prev.msg.trades?.length
    runInfoRef.current = {
      len: bars.length,
      first: bars[0]?.time ?? 0,
      last: bars[bars.length - 1]?.time ?? 0,
      key
    }
    partialRef.current = canPartial ? { k, w: PARTIAL_WARMUP } : null
    let data = seriesData
    if (canPartial) {
      const n = k + PARTIAL_WARMUP
      const cut = (a: ArrayLike<number>) => (a as Float64Array).subarray(0, n)
      data = {
        time: cut(seriesData.time),
        open: cut(seriesData.open),
        high: cut(seriesData.high),
        low: cut(seriesData.low),
        close: cut(seriesData.close),
        volume: cut(seriesData.volume)
      }
    }
    w.postMessage({
      source: script,
      data,
      live: liveMode,
      inputs: inputValues,
      syminfo: {
        ticker: instrumentLabel(useStore.getState().chartSymbol),
        mintick: market.tickSize(useStore.getState().chartSymbol)
      }
    })
  }
  runRef.current = runScript

  // Live mode: every time the latest bar changes (new tick), re-run the script so
  // indicators follow the forming bar in realtime.
  useEffect(() => {
    if (liveMode && hasRun.current) runRef.current()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMode, seriesData])

  // Replay: re-run the script as the replay cursor moves (and once more when replay exits).
  const replayActive = useStore((s) => s.replay.active)
  const replayWas = useRef(false)
  useEffect(() => {
    if (!hasRun.current) return
    if (!replayActive && !replayWas.current) return
    replayWas.current = replayActive
    const st = useStore.getState()
    if (st.series.length === 0 && st.inputDefs.length === 0) return
    // No debounce: a debounce restarts on every bar and starves while playing fast.
    // runScript already coalesces: if a run is in flight it queues exactly one re-run.
    runRef.current()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayActive, seriesData])

  // Editing an input value re-runs the script with the override applied.
  useEffect(() => {
    if (firstInputs.current) {
      firstInputs.current = false
      return
    }
    if (hasRun.current) runRef.current()
  }, [inputValues])

  // The script window grew (older history in view): re-run so indicator values cover it.
  const prevSeriesRef = useRef(seriesData)
  useEffect(() => {
    if (prevSeriesRef.current === seriesData) return
    prevSeriesRef.current = seriesData
    const st = useStore.getState()
    if (!hasRun.current || liveMode || st.replay.active) return
    const id = window.setTimeout(() => runRef.current(), 350)
    return () => window.clearTimeout(id)
  }, [seriesData, liveMode])

  const [historyOpen, setHistoryOpen] = useState(false)
  const [scriptsOpen, setScriptsOpen] = useState(false)
  // id of the library script awaiting delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  // saved version count per script id, refreshed each time the Scripts dropdown opens
  const [versionCounts, setVersionCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!scriptsOpen) return
    void loadAllVersions().then((all) => {
      const counts: Record<string, number> = {}
      for (const v of all) if (v.scriptId) counts[v.scriptId] = (counts[v.scriptId] ?? 0) + 1
      setVersionCounts(counts)
    })
  }, [scriptsOpen])
  // Output pane can be hidden entirely (editor then fills the panel); persisted.
  const [outputHidden, setOutputHidden] = useState(() => {
    return local.getBool('consoleOutputHidden', true)
  })
  const toggleOutput = () =>
    setOutputHidden((v) => {
      local.setBool('consoleOutputHidden', !v)
      return !v
    })
  const library = useStore((s) => s.scripts)
  const sessions = useStore((s) => s.scriptIndicators)
  const linkedDef = useStore((s) => s.linkedScriptDef)
  const linkedDefExists = !!linkedDef && library.some((d) => d.id === linkedDef)
  // New script: blank editor, unlinked from any library script and session so Run creates a fresh one.
  const newScript = () => {
    const st = useStore.getState()
    st.setLinkedScriptInd(null)
    st.setLinkedScriptDef(null)
    st.setScript("//@version=6\nindicator('My script', overlay=true)\n\n")
    st.setInputDefs([])
    useStore.setState({ inputValues: {} })
    setScriptsOpen(false)
  }
  // Open an existing chart script: load its source and link so Run updates it in place.
  const openScript = (defId: string) => {
    const st = useStore.getState()
    const d = st.scripts.find((x) => x.id === defId)
    if (!d) return
    const first = st.scriptIndicators.find((i) => i.scriptId === defId && !i.versionId)
    st.setScript(d.source)
    st.setLinkedScriptDef(d.id)
    st.setLinkedScriptInd(first ? first.id : null)
    useStore.setState({ inputValues: first ? { ...first.inputs } : {} })
    setScriptsOpen(false)
  }
  const importRef = useRef<HTMLInputElement>(null)
  // Export/import report to the output pane, so reveal it.
  const report = (line: string) => {
    appendConsole(line)
    // not persisted: the saved toggle stays as the user left it
    setOutputHidden(false)
  }
  const onExport = () => {
    setScriptsOpen(false)
    exportScripts().then(
      (n) => report('Exported ' + n + ' scripts.'),
      (err) => report('Export failed: ' + err.message)
    )
  }
  const onImportFile = (input: HTMLInputElement) => {
    const file = input.files?.[0]
    // reset so picking the same file again fires change
    input.value = ''
    if (!file) return
    setScriptsOpen(false)
    importScripts(file).then(report, (err) => report('Import failed: ' + err.message))
  }
  // Editor/output split: fraction of the height given to the editor (default 90% / 10%).
  const splitRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const [split, setSplit] = useState(() =>
    local.getNumber('consoleSplit', 0.9, (v) => v >= 0.08 && v <= 0.92)
  )
  const saveSplit = (v: number) => {
    local.setNumber('consoleSplit', v, 150)
  }
  const linkedExists = useStore(
    (s) => !!s.linkedScriptInd && s.scriptIndicators.some((i) => i.id === s.linkedScriptInd)
  )
  // Run = add to chart: the script becomes (or updates) a chart indicator with its own
  // runner (like SMA/RSI); the console stays linked so the next Run updates it in place.
  const addToChart = () => {
    const st = useStore.getState()
    const script = st.script
    const m = /indicator\(\s*["']([^"']+)["']/.exec(script)
    const title = m ? m[1] : 'Script'
    const inputs = { ...inputValues }
    const defId = st.saveScript(linkedDefExists ? st.linkedScriptDef : null, title, script)
    st.setLinkedScriptDef(defId)
    if (linkedExists && st.linkedScriptInd) {
      st.updateScriptIndicator(st.linkedScriptInd, { title, source: script, inputs })
    } else {
      const sid = st.addScriptIndicator(title, script, inputs, defId)
      st.setLinkedScriptInd(sid)
    }
    void addVersion(defId, title, script)
    hasRun.current = false
    st.setSeries([])
    st.setDraws([])
    st.setShapes([])
    st.setFills([])
    st.setBgcolors([])
    st.setAlerts([])
    st.setHlines([])
    st.setScriptHidden(false)
  }
  attachRef.current = addToChart

  const stopScript = () => {
    const old = workerRef.current
    if (!old || !running) return
    // Terminating and recreating the worker aborts the running script.
    old.terminate()
    workerRef.current = createWorker()
    pendingRef.current = false
    setRunning(false)
    setHlines([])
    setStatus('stopped')
    appendConsole('Execution stopped.')
  }

  const btnClass = (disabled: boolean) =>
    'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md ' +
    (disabled
      ? 'text-[color:var(--c-border2)]'
      : 'text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]')

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-[color:var(--c-bg)]">
      {confirmDelete && (
        <ConfirmDialog
          title="Delete script"
          message={'Delete this script and its version history? This cannot be undone.'}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const st = useStore.getState()
            const editing = st.linkedScriptDef === confirmDelete
            st.removeScript(confirmDelete)
            // keep the editor as is when another script was deleted
            if (editing) newScript()
            setConfirmDelete(null)
          }}
        />
      )}
      {/* Toolbar: run / stop / clear + execution status */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[color:var(--c-border)] px-2 py-1 [&_img]:shrink-0">
        <div className="relative inline-flex shrink-0">
          <button
            type="button"
            onClick={runScript}
            disabled={running}
            title="Run and save script, add to chart [Ctrl + Enter] [Ctrl + S]"
            className={btnClass(running)}
          >
            <Icon name="play" rail="sm" />
          </button>
          <span className="pointer-events-none absolute bottom-0 end-0 min-w-[14px] select-none rounded-sm bg-[color:var(--c-raised)]/60 px-0.5 text-center font-mono text-[8px] leading-[10px] text-[color:var(--c-fg)] backdrop-blur-sm">
            {/^\d/.test(status)
              ? status
              : status.startsWith('err') || status === 'failed'
                ? 'err'
                : status === 'idle' || status === 'stopped'
                  ? ''
                  : '…'}
          </span>
        </div>
        <button
          type="button"
          onClick={stopScript}
          disabled={!running}
          title="Stop execution"
          className={btnClass(!running)}
        >
          <Icon name="square" rail="sm" />
        </button>
        <button
          type="button"
          onClick={clearConsole}
          disabled={running}
          title="Clear output"
          className={btnClass(running)}
        >
          <Icon name="trash-2" rail="sm" />
        </button>
        <button
          type="button"
          onClick={() => setLiveMode(!liveMode)}
          title="Re-run the script on every tick (realtime bar)"
          className={
            'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md ' +
            (liveMode
              ? 'bg-[color:var(--c-accent)] text-[color:var(--c-on-accent)]'
              : 'text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]')
          }
        >
          <Icon name="zap" rail="sm" />
        </button>
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setHistoryOpen(false)
              setScriptsOpen((v) => !v)
            }}
            data-dd=""
            title="Open a script on the chart"
            className={
              'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]'
            }
          >
            <Icon name="folder-open" rail="sm" />
          </button>
          {scriptsOpen && (
            <Popup
              onClose={() => setScriptsOpen(false)}
              className="start-0 top-full mt-1 w-72 !p-0"
            >
              <PopupHeader>
                <span>Scripts</span>
                <button
                  type="button"
                  onClick={newScript}
                  className="flex items-center gap-1 rounded-lg bg-[color:var(--c-strong)] px-3 py-1 text-xs font-semibold text-[color:var(--c-bg)] hover:bg-[color:var(--c-fg)]"
                >
                  <Icon name="plus" size={12} />
                  New
                </button>
              </PopupHeader>
              <div className="max-h-60 overflow-auto p-1">
                {library.length === 0 && (
                  <PopupEmpty>No scripts yet. Run one to save it.</PopupEmpty>
                )}
                {library.map((d) => {
                  const n = sessions.filter((i) => i.scriptId === d.id).length
                  return (
                    <PopupItem
                      key={d.id}
                      active={d.id === linkedDef}
                      onClick={() => openScript(d.id)}
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            setScriptsOpen(false)
                            setConfirmDelete(d.id)
                          }}
                          title="Delete script"
                          aria-label={'Delete ' + d.title}
                          className="cursor-pointer text-[color:var(--c-muted)] opacity-0 hover:text-[color:var(--c-down)] focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
                        >
                          <Icon name="trash-2" size={14} />
                        </button>
                      }
                    >
                      <span className="truncate">{d.title}</span>
                      {versionCounts[d.id] > 0 && (
                        <span className="shrink-0 text-[10px] text-[color:var(--c-muted)]">
                          {'v' + versionCounts[d.id]}
                        </span>
                      )}
                      {n > 0 && (
                        <span className="shrink-0 text-[10px] text-[color:var(--c-muted)]">
                          {n + ' on chart'}
                        </span>
                      )}
                      {d.id === linkedDef && (
                        <span className="ms-auto rounded-md bg-[color:var(--c-strong)] px-1.5 py-px text-[10px] font-semibold text-[color:var(--c-bg)]">
                          editing
                        </span>
                      )}
                    </PopupItem>
                  )
                })}
              </div>
              <div className="flex gap-2 border-t border-[color:var(--c-border)] px-3 py-2 text-xs text-[color:var(--c-fg)]">
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  className={'flex-1 ' + GHOST_BTN}
                >
                  Import
                </button>
                <button
                  type="button"
                  onClick={onExport}
                  disabled={library.length === 0}
                  className={'flex-1 ' + GHOST_BTN}
                >
                  Export all
                </button>
              </div>
            </Popup>
          )}
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => onImportFile(e.currentTarget)}
          />
        </div>
        <button
          type="button"
          onClick={newScript}
          title="New script"
          className={
            'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]'
          }
        >
          <Icon name="plus" rail="sm" />
        </button>
        <button
          type="button"
          onClick={toggleOutput}
          title={outputHidden ? 'Show output' : 'Hide output'}
          className={
            'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md ' +
            (outputHidden
              ? 'text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]'
              : 'bg-[color:var(--c-raised)] text-[color:var(--c-fg)] hover:bg-[color:var(--c-border)]')
          }
        >
          <Icon name="panel-bottom" rail="sm" />
        </button>
        <div className="ms-auto flex shrink-0 items-center gap-0.5 rounded-md border border-[color:var(--c-border)] p-0.5 ps-0.5">
          <button
            type="button"
            onClick={() => {
              const st = useStore.getState()
              if (st.linkedScriptInd && linkedExists) st.setSindSettingsId(st.linkedScriptInd)
              else setSettingsOpen(true)
            }}
            disabled={inputDefs.length === 0 && !linkedExists}
            title="Script settings (inputs)"
            className={
              'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md ' +
              (inputDefs.length === 0 && !linkedExists
                ? 'opacity-40'
                : 'text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]')
            }
          >
            <Icon name="settings" rail="sm" />
          </button>
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setScriptsOpen(false)
                setHistoryOpen((v) => !v)
              }}
              data-dd=""
              title="Version history"
              className={
                'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[color:var(--c-muted)] hover:bg-[color:var(--c-border)] hover:text-[color:var(--c-fg)]'
              }
            >
              <Icon name="history" rail="sm" />
            </button>
            {historyOpen && (
              <ScriptHistory
                scriptId={linkedDefExists ? linkedDef : null}
                onAddVersion={(v) => {
                  const st = useStore.getState()
                  const sid = st.addScriptIndicator(
                    v.title,
                    v.source,
                    {},
                    st.linkedScriptDef ?? undefined,
                    v.id
                  )
                  st.setLinkedScriptInd(sid)
                  setScript(v.source)
                }}
                onRestore={(src) => setScript(src)}
                onClose={() => setHistoryOpen(false)}
              />
            )}
          </div>
          <button
            type="button"
            disabled={!linkedDefExists}
            onClick={() => setConfirmDelete(linkedDef)}
            title="Delete this script completely"
            className={
              'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md ' +
              (linkedDefExists
                ? 'text-[color:var(--c-down)] hover:bg-[color:var(--c-border)]'
                : 'opacity-40')
            }
          >
            <Icon name="trash-2" rail="sm" />
          </button>
        </div>
      </div>

      <div ref={splitRef} className="flex min-h-0 flex-1 flex-col">
        {/* Editor (90% by default) */}
        <div
          className="flex min-h-0 flex-col"
          style={{ flex: outputHidden ? '1 1 0%' : split + ' 1 0%' }}
        >
          <EditorBinding onRun={runScript} />
        </div>

        {/* Draggable divider between editor and output (double-click resets to 90/10) */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize editor and output"
          title="Drag to resize (double-click to reset)"
          className={
            'h-1.5 shrink-0 cursor-row-resize touch-none border-y border-[color:var(--c-border)] bg-[color:var(--c-bg)] hover:bg-[color:var(--c-accent)]' +
            (outputHidden ? ' hidden' : '')
          }
          onPointerDown={(e) => {
            draggingRef.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current || !splitRef.current) return
            const r = splitRef.current.getBoundingClientRect()
            if (r.height <= 0) return
            const v = (e.clientY - r.top) / r.height
            setSplit(Math.min(0.92, Math.max(0.08, v)))
          }}
          onPointerUp={(e) => {
            draggingRef.current = false
            e.currentTarget.releasePointerCapture(e.pointerId)
            saveSplit(split)
          }}
          onDoubleClick={() => {
            setSplit(0.9)
            saveSplit(0.9)
          }}
        />

        {/* Output (10% by default) */}
        <div
          ref={outputRef}
          style={{ flex: 1 - split + ' 1 0%', display: outputHidden ? 'none' : undefined }}
          className="min-h-0 overflow-auto scroll-area p-2 font-mono text-xs leading-5 text-[color:var(--c-fg)]"
        >
          {consoleLines.length === 0 ? (
            <span className="text-[color:var(--c-muted)]">
              Output will appear here. Press Run (Ctrl+Enter or Ctrl+S).
            </span>
          ) : (
            consoleLines.map((line, i) => (
              <div
                key={i}
                className={
                  line.startsWith('Error') || line.startsWith('Worker')
                    ? 'text-[color:var(--c-down)]'
                    : ''
                }
              >
                {line}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

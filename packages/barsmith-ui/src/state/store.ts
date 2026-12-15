import { create } from 'zustand'
import type { InputDef } from '@barsmith/lang'
import { defaultStyleFor } from './drawingStyle'
import { deleteScriptVersions } from './scriptHistory'
import { local } from '../data'
import {
  applyAccentStyle,
  applyEditorStyle,
  applyFont,
  applyEditorFont,
  loadEditorFontId,
  loadAccentStyle,
  loadEditorStyle,
  loadFontId
} from './themeStyle'
import type { AccentStyle, EditorStyle } from './themeStyle'
import {
  type PlotSeriesUi,
  type TradeUi,
  type ShapeUi,
  type ReplayState,
  type FillUi,
  type ToolType,
  type DrawingStyle,
  type Drawing,
  type DrawingTemplate,
  type IndicatorType,
  type IndicatorConfig,
  INDICATOR_COLORS,
  INDICATOR_PARAM_DEFAULTS,
  type ScriptIndicator,
  type ScriptDef,
  type ScriptIndResult,
  type CanvasSettings,
  DEFAULT_CANVAS_SETTINGS,
  type PriceAlert,
  type AlertLogEntry
} from './types'

export * from './types'

import {
  DEFAULT_SCRIPT,
  FAV_HIDDEN_KEY,
  FAV_INT_KEY,
  FAV_KEY,
  KEEP_EDGE_KEY,
  SCRIPT_STORAGE_KEY,
  THEME_DEFAULTS,
  accentHex,
  applyTheme,
  loadCanvasSettings,
  loadFavBarHidden,
  loadFavIntervals,
  loadFavs,
  loadIndicators,
  loadKeepLeftEdge,
  loadLastStyles,
  loadLibrary,
  loadSavedScript,
  loadTheme,
  loadToolFlags,
  newDrawingLook,
  rememberStyle,
  saveCanvasSettings,
  saveLib,
  saveScriptInds,
  saveToolFlags,
  themedCanvas
} from './persist'
import type { LastStyles, ThemeName } from './persist'

export { THEME_DEFAULTS, accentHex, newDrawingLook }
export type { ThemeName }

const ALERT_LOG_MAX = 200

function loadAlertLog(): AlertLogEntry[] {
  return local.getArray<AlertLogEntry>('alertLog', []).slice(-ALERT_LOG_MAX)
}

function saveAlertLog(log: AlertLogEntry[]): AlertLogEntry[] {
  local.setArray('alertLog', log, 200)
  return log
}

function loadPriceAlerts(): PriceAlert[] {
  return local.getArray<PriceAlert>('priceAlerts', [])
}

function savePriceAlerts(alerts: PriceAlert[]): PriceAlert[] {
  local.setArray('priceAlerts', alerts)
  return alerts
}

interface AppState {
  scriptHidden: boolean
  setScriptHidden: (v: boolean) => void
  settingsOpen: boolean
  setSettingsOpen: (v: boolean) => void
  script: string
  setScript: (script: string) => void
  consoleLines: string[]
  appendConsole: (line: string) => void
  appendConsoleMany: (lines: string[]) => void
  clearConsole: () => void
  running: boolean
  setRunning: (running: boolean) => void
  hlines: number[]
  setHlines: (hlines: number[]) => void
  liveMode: boolean
  setLiveMode: (liveMode: boolean) => void
  replay: ReplayState
  setReplay: (patch: Partial<ReplayState>) => void
  bgcolors: { bar: number; color: string }[]
  setBgcolors: (bgcolors: { bar: number; color: string }[]) => void
  fills: FillUi[]
  setFills: (fills: FillUi[]) => void
  alerts: { bar: number; title: string }[]
  setAlerts: (alerts: { bar: number; title: string }[]) => void
  priceAlerts: PriceAlert[]
  alertEditId: string | null
  setAlertEditId: (id: string | null) => void
  patchPriceAlert: (id: string, patch: Partial<Omit<PriceAlert, 'id'>>) => void
  untriggerPriceAlert: (id: string) => void
  chartSymbol: string
  setChartSymbol: (symbol: string) => void
  firingAlerts: string[]
  alertLog: AlertLogEntry[]
  addAlertLog: (items: { title: string; symbol: string }[]) => void
  clearAlertLog: () => void
  triggerPriceAlert: (id: string) => void
  addPriceAlert: (price: number) => void
  updatePriceAlert: (id: string, price: number) => void
  removePriceAlert: (id: string) => void
  trades: TradeUi[]
  setTrades: (trades: TradeUi[]) => void
  openTrade: TradeUi | null
  setOpenTrade: (t: TradeUi | null) => void
  shapes: ShapeUi[]
  setShapes: (shapes: ShapeUi[]) => void
  draws: Array<Record<string, unknown>>
  setDraws: (draws: Array<Record<string, unknown>>) => void
  scriptOverlay: boolean
  setScriptOverlay: (v: boolean) => void
  series: PlotSeriesUi[]
  setSeries: (series: PlotSeriesUi[]) => void
  scriptBarCount: number
  setScriptBarCount: (n: number) => void
  inputDefs: InputDef[]
  setInputDefs: (inputDefs: InputDef[]) => void
  inputValues: Record<string, number | string>
  setInputValue: (name: string, value: number | string) => void
  indicators: IndicatorConfig[]
  addIndicator: (type: IndicatorType) => void
  removeIndicator: (id: string) => void
  updateIndicator: (id: string, patch: Partial<Omit<IndicatorConfig, 'id' | 'type'>>) => void
  indicatorSettingsId: string | null
  setIndicatorSettingsId: (id: string | null) => void
  scriptIndicators: ScriptIndicator[]
  scripts: ScriptDef[]
  saveScript: (id: string | null, title: string, source: string) => string
  removeScript: (id: string) => void
  addScripts: (list: ScriptDef[]) => void
  addScriptIndicator: (
    title: string,
    source: string,
    inputs: Record<string, number | string>,
    scriptId?: string,
    versionId?: string
  ) => string
  updateScriptIndicator: (id: string, patch: Partial<Omit<ScriptIndicator, 'id'>>) => void
  removeScriptIndicator: (id: string) => void
  scriptIndResults: Record<string, ScriptIndResult>
  setScriptIndResult: (id: string, r: ScriptIndResult) => void
  scriptIndStatus: Record<string, { state: 'loading' | 'running' | 'done' | 'error'; ms?: number }>
  setScriptIndStatus: (
    id: string,
    s: { state: 'loading' | 'running' | 'done' | 'error'; ms?: number }
  ) => void
  linkedScriptInd: string | null
  setLinkedScriptInd: (id: string | null) => void
  linkedScriptDef: string | null
  setLinkedScriptDef: (id: string | null) => void
  sindSettingsId: string | null
  setSindSettingsId: (id: string | null) => void
  canvasSettings: CanvasSettings
  setCanvasSettings: (s: CanvasSettings) => void
  theme: ThemeName
  setTheme: (t: ThemeName) => void
  accentStyle: AccentStyle | null
  setAccentStyle: (s: AccentStyle | null) => void
  editorStyle: EditorStyle | null
  setEditorStyle: (s: EditorStyle | null) => void
  fontId: string
  setFont: (id: string) => void
  editorFontId: string
  setEditorFont: (id: string) => void
  canvasSettingsOpen: boolean
  setCanvasSettingsOpen: (v: boolean) => void
  tool: ToolType
  setTool: (tool: ToolType) => void
  favTools: ToolType[]
  reorderFavTools: (from: number, to: number) => void
  ctrlDown: boolean
  toggleFavTool: (tool: ToolType) => void
  favBarHidden: boolean
  setFavBarHidden: (v: boolean) => void
  appFullscreen: boolean | null
  setAppFullscreen: (v: boolean | null) => void
  keepLeftEdge: boolean
  setKeepLeftEdge: (v: boolean) => void
  favIntervals: number[]
  toggleFavInterval: (sec: number) => void
  drawings: Drawing[]
  drawingsBySymbol: Record<string, Drawing[]>
  past: Drawing[][]
  future: Drawing[][]
  selectedId: string | null
  selectedIds: string[]
  selectDrawing: (id: string | null) => void
  selectAllDrawings: (lockedOnly: boolean) => void
  removeDrawings: (ids: string[]) => void
  toggleLockedMany: (ids: string[]) => void
  removeUnlockedDrawings: () => void
  addDrawing: (d: Drawing) => void
  updateDrawing: (id: string, updater: (d: Drawing) => Drawing) => void
  removeDrawing: (id: string) => void
  undo: () => void
  redo: () => void
  clearAll: () => void
  drawingDrag: boolean
  magnet: 'off' | 'weak' | 'strong'
  setMagnet: (v: 'off' | 'weak' | 'strong') => void
  lockAll: boolean
  setLockAll: (v: boolean) => void
  hideAll: boolean
  setHideAll: (v: boolean) => void
  toggleVisible: (id: string) => void
  toggleLocked: (id: string) => void
  updateStyle: (id: string, style: Partial<DrawingStyle>) => void
  commitDrawing: (id: string, next: Drawing) => void
  drawingSettingsId: string | null
  setDrawingSettingsId: (id: string | null) => void
  drawingTemplates: DrawingTemplate[]
  defaultTemplates: Record<string, string>
  lastStyles: LastStyles
  saveTemplate: (tool: ToolType, name: string, color: string, style: DrawingStyle) => void
  deleteTemplate: (id: string) => void
  setDefaultTemplate: (tool: ToolType, id: string | null) => void
  reorderTemplate: (tool: ToolType, from: number, to: number) => void
}

// theme and styles apply at module load, before the first render
applyTheme(loadTheme())
const INITIAL_LIB = loadLibrary()
const INITIAL_ACCENT = loadAccentStyle()
const INITIAL_EDITOR = loadEditorStyle()
applyAccentStyle(INITIAL_ACCENT, loadTheme())
applyEditorStyle(INITIAL_EDITOR)
const INITIAL_FONT = loadFontId()
applyFont(INITIAL_FONT)
const INITIAL_EDITOR_FONT = loadEditorFontId()
applyEditorFont(INITIAL_EDITOR_FONT)

let nextId = 0
export const drawingId = () => 'd' + Date.now().toString(36) + (nextId++).toString(36)

// the data layer debounces the write and flushes it on pagehide / hidden
function persistScript(s: string): void {
  local.setString(SCRIPT_STORAGE_KEY, s, 400)
}

export const useStore = create<AppState>((set) => ({
  scriptHidden: false,
  setScriptHidden: (scriptHidden) => set({ scriptHidden }),
  settingsOpen: false,
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  script: loadSavedScript(),
  setScript: (script) => {
    persistScript(script)
    set({ script })
  },
  consoleLines: [],
  appendConsole: (line) =>
    set((state) => ({ consoleLines: [...state.consoleLines.slice(-499), line] })),
  appendConsoleMany: (lines) =>
    set((state) => ({ consoleLines: [...state.consoleLines, ...lines].slice(-500) })),
  clearConsole: () => set({ consoleLines: [] }),
  running: false,
  setRunning: (running) => set({ running }),
  hlines: [],
  setHlines: (hlines) => set({ hlines }),
  liveMode: false,
  setLiveMode: (liveMode) => set({ liveMode }),
  replay: { active: false, playing: false, picking: false, speed: 1, time: 0 },
  setReplay: (patch) => set((state) => ({ replay: { ...state.replay, ...patch } })),
  bgcolors: [],
  setBgcolors: (bgcolors) => set({ bgcolors }),
  fills: [],
  setFills: (fills) => set({ fills }),
  alerts: [],
  alertLog: loadAlertLog(),
  addAlertLog: (items) =>
    set((state) => {
      if (items.length === 0) return state
      const now = Date.now()
      const added = items.map((it, i) => ({
        id: now + '-' + i + '-' + Math.random().toString(36).slice(2, 6),
        title: it.title,
        symbol: it.symbol,
        time: now
      }))
      return { alertLog: saveAlertLog([...state.alertLog, ...added].slice(-ALERT_LOG_MAX)) }
    }),
  clearAlertLog: () => set({ alertLog: saveAlertLog([]) }),
  setAlerts: (alerts) => set({ alerts }),
  priceAlerts: loadPriceAlerts(),
  firingAlerts: [],
  alertEditId: null,
  setAlertEditId: (alertEditId) => set({ alertEditId }),
  patchPriceAlert: (id, patch) =>
    set((state) => ({
      priceAlerts: savePriceAlerts(
        state.priceAlerts.map((a) => (a.id === id ? { ...a, ...patch } : a))
      )
    })),
  untriggerPriceAlert: (id) =>
    set((state) => ({ firingAlerts: state.firingAlerts.filter((x) => x !== id) })),
  triggerPriceAlert: (id) =>
    set((state) =>
      state.firingAlerts.includes(id) ? state : { firingAlerts: [...state.firingAlerts, id] }
    ),
  chartSymbol: '',
  // Each symbol keeps its own drawings (object tree): park the current set, load the next. The first symbol inherits drawings created before any symbol was set.
  setChartSymbol: (chartSymbol) =>
    set((state) => {
      if (state.chartSymbol === chartSymbol) return state
      const map = { ...state.drawingsBySymbol }
      if (state.chartSymbol) map[state.chartSymbol] = state.drawings
      return {
        chartSymbol,
        drawingsBySymbol: map,
        drawings: map[chartSymbol] ?? (state.chartSymbol === '' ? state.drawings : []),
        past: [],
        future: [],
        selectedId: null,
        selectedIds: [],
        drawingSettingsId: null
      }
    }),
  addPriceAlert: (price) =>
    set((state) => ({
      priceAlerts: savePriceAlerts([
        ...state.priceAlerts,
        { id: 'pa' + Date.now() + Math.random(), price, symbol: state.chartSymbol }
      ])
    })),
  updatePriceAlert: (id, price) =>
    set((state) => ({
      priceAlerts: savePriceAlerts(
        state.priceAlerts.map((a) => (a.id === id ? { ...a, price } : a))
      )
    })),
  removePriceAlert: (id) =>
    set((state) => ({
      priceAlerts: savePriceAlerts(state.priceAlerts.filter((a) => a.id !== id)),
      firingAlerts: state.firingAlerts.filter((x) => x !== id)
    })),
  trades: [],
  setTrades: (trades) => set({ trades }),
  openTrade: null,
  setOpenTrade: (openTrade) => set({ openTrade }),
  shapes: [],
  setShapes: (shapes) => set({ shapes }),
  draws: [],
  setDraws: (draws) => set({ draws }),
  scriptOverlay: true,
  setScriptOverlay: (scriptOverlay) => set({ scriptOverlay }),
  series: [],
  setSeries: (series) => set({ series }),
  scriptBarCount: 0,
  setScriptBarCount: (scriptBarCount) => set({ scriptBarCount }),
  inputDefs: [],
  setInputDefs: (inputDefs) => set({ inputDefs }),
  inputValues: {},
  setInputValue: (name, value) =>
    set((state) => ({ inputValues: { ...state.inputValues, [name]: value } })),
  indicators: loadIndicators(),
  addIndicator: (type) =>
    set((state) => {
      if (state.indicators.length >= 5) return state
      const id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      return {
        indicators: [
          ...state.indicators,
          {
            id,
            type,
            color: INDICATOR_COLORS[type],
            params: INDICATOR_PARAM_DEFAULTS[type]
          }
        ]
      }
    }),
  // chart background and grid always follow the active theme (and accent template) on start
  canvasSettings: themedCanvas(loadCanvasSettings(), INITIAL_ACCENT, loadTheme()),
  setCanvasSettings: (s) =>
    set(() => {
      saveCanvasSettings(s)
      return { canvasSettings: s }
    }),
  theme: loadTheme(),
  setTheme: (theme) =>
    set((state) => {
      saveCanvasSettings(state.canvasSettings, state.theme)
      applyTheme(theme)
      applyAccentStyle(state.accentStyle, theme)
      const cs = loadCanvasSettings(theme)
      return {
        theme,
        canvasSettings: themedCanvas(cs, state.accentStyle, theme)
      }
    }),
  accentStyle: INITIAL_ACCENT,
  setAccentStyle: (accentStyle) => {
    const st = useStore.getState()
    applyAccentStyle(accentStyle, st.theme)
    const cs = themedCanvas(st.canvasSettings, accentStyle, st.theme)
    saveCanvasSettings(cs, st.theme)
    set({ accentStyle, canvasSettings: cs })
  },
  editorFontId: INITIAL_EDITOR_FONT,
  setEditorFont: (editorFontId) => {
    applyEditorFont(editorFontId)
    set({ editorFontId })
  },
  fontId: INITIAL_FONT,
  setFont: (fontId) => {
    applyFont(fontId)
    set({ fontId })
  },
  editorStyle: INITIAL_EDITOR,
  setEditorStyle: (editorStyle) => {
    applyEditorStyle(editorStyle)
    set({ editorStyle })
  },
  canvasSettingsOpen: false,
  setCanvasSettingsOpen: (canvasSettingsOpen) => set({ canvasSettingsOpen }),
  scriptIndicators: INITIAL_LIB.inds,
  scripts: INITIAL_LIB.scripts,
  saveScript: (id, title, source) => {
    let defId: string = id ?? ''
    set((state) => {
      const exists = id !== null && state.scripts.some((d) => d.id === id)
      if (!exists) {
        defId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      }
      const scripts = exists
        ? state.scripts.map((d) => (d.id === defId ? { ...d, title, source } : d))
        : [...state.scripts, { id: defId, title, source }]
      saveLib(scripts)
      const inds = state.scriptIndicators.map((i) =>
        i.scriptId === defId && !i.versionId ? { ...i, title, source } : i
      )
      saveScriptInds(inds)
      return { scripts, scriptIndicators: inds }
    })
    return defId
  },
  addScripts: (list) =>
    set((state) => {
      const scripts = [...state.scripts, ...list]
      saveLib(scripts)
      return { scripts }
    }),
  removeScript: (id) =>
    set((state) => {
      const scripts = state.scripts.filter((d) => d.id !== id)
      saveLib(scripts)
      const gone = state.scriptIndicators.filter((i) => i.scriptId === id).map((i) => i.id)
      const inds = state.scriptIndicators.filter((i) => i.scriptId !== id)
      saveScriptInds(inds)
      void deleteScriptVersions(id)
      const results = { ...state.scriptIndResults }
      const status = { ...state.scriptIndStatus }
      for (const g of gone) {
        delete results[g]
        delete status[g]
      }
      return {
        scripts,
        scriptIndicators: inds,
        scriptIndResults: results,
        scriptIndStatus: status,
        linkedScriptDef: state.linkedScriptDef === id ? null : state.linkedScriptDef,
        linkedScriptInd:
          state.linkedScriptInd && gone.includes(state.linkedScriptInd)
            ? null
            : state.linkedScriptInd
      }
    }),
  addScriptIndicator: (title, source, inputs, scriptId, versionId) => {
    const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    set((state) => {
      let scripts = state.scripts
      let defId = scriptId
      if (!defId) {
        const hit = scripts.find((d) => d.title === title && d.source === source)
        if (hit) {
          defId = hit.id
        } else {
          defId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
          scripts = [...scripts, { id: defId, title, source }]
          saveLib(scripts)
        }
      }
      const next = [
        ...state.scriptIndicators,
        { id, scriptId: defId, versionId, title, source, inputs }
      ]
      saveScriptInds(next)
      return { scriptIndicators: next, scripts }
    })
    return id
  },
  updateScriptIndicator: (id, patch) =>
    set((state) => {
      const next = state.scriptIndicators.map((i) => (i.id === id ? { ...i, ...patch } : i))
      saveScriptInds(next)
      return { scriptIndicators: next }
    }),
  removeScriptIndicator: (id) =>
    set((state) => {
      const next = state.scriptIndicators.filter((i) => i.id !== id)
      saveScriptInds(next)
      const rest = { ...state.scriptIndResults }
      delete rest[id]
      const restStatus = { ...state.scriptIndStatus }
      delete restStatus[id]
      return {
        scriptIndicators: next,
        scriptIndResults: rest,
        scriptIndStatus: restStatus,
        linkedScriptInd: state.linkedScriptInd === id ? null : state.linkedScriptInd
      }
    }),
  scriptIndResults: {},
  scriptIndStatus: {},
  setScriptIndStatus: (id, s) =>
    set((state) => ({ scriptIndStatus: { ...state.scriptIndStatus, [id]: s } })),
  setScriptIndResult: (id, r) =>
    set((state) => ({ scriptIndResults: { ...state.scriptIndResults, [id]: r } })),
  sindSettingsId: null,
  setSindSettingsId: (sindSettingsId) => set({ sindSettingsId }),
  linkedScriptInd: null,
  setLinkedScriptInd: (linkedScriptInd) => set({ linkedScriptInd }),
  linkedScriptDef: null,
  setLinkedScriptDef: (linkedScriptDef) => set({ linkedScriptDef }),
  removeIndicator: (id) =>
    set((state) => ({ indicators: state.indicators.filter((i) => i.id !== id) })),
  updateIndicator: (id, patch) =>
    set((state) => ({
      indicators: state.indicators.map((i) => (i.id === id ? { ...i, ...patch } : i))
    })),
  indicatorSettingsId: null,
  setIndicatorSettingsId: (indicatorSettingsId) => set({ indicatorSettingsId }),
  tool: 'cursor',
  setTool: (tool) => set({ tool }),
  ctrlDown: false,
  reorderFavTools: (from, to) =>
    set((state) => {
      if (from === to || from < 0 || from >= state.favTools.length) return {}
      const next = state.favTools.slice()
      const [moved] = next.splice(from, 1)
      next.splice(Math.max(0, Math.min(to, next.length)), 0, moved)
      local.setArray(FAV_KEY, next)
      return { favTools: next }
    }),
  favTools: loadFavs(),
  toggleFavTool: (tool) =>
    set((state) => {
      const next = state.favTools.includes(tool)
        ? state.favTools.filter((t) => t !== tool)
        : [...state.favTools, tool]
      local.setArray(FAV_KEY, next)
      return { favTools: next }
    }),
  keepLeftEdge: loadKeepLeftEdge(),
  setKeepLeftEdge: (keepLeftEdge) => {
    local.setBool(KEEP_EDGE_KEY, keepLeftEdge)
    set({ keepLeftEdge })
  },
  favIntervals: loadFavIntervals(),
  toggleFavInterval: (sec) =>
    set((state) => {
      const next = state.favIntervals.includes(sec)
        ? state.favIntervals.filter((n) => n !== sec)
        : [...state.favIntervals, sec].sort((a, b) => a - b)
      local.setArray(FAV_INT_KEY, next)
      return { favIntervals: next }
    }),
  appFullscreen: null,
  setAppFullscreen: (appFullscreen) => set({ appFullscreen }),
  favBarHidden: loadFavBarHidden(),
  setFavBarHidden: (favBarHidden) => {
    local.setBool(FAV_HIDDEN_KEY, favBarHidden)
    set({ favBarHidden })
  },
  drawingDrag: false,
  magnet: loadToolFlags().magnet,
  setMagnet: (magnet) => {
    saveToolFlags({ magnet })
    set({ magnet })
  },
  lockAll: loadToolFlags().lockAll,
  setLockAll: (lockAll) => {
    saveToolFlags({ lockAll })
    set({ lockAll })
  },
  hideAll: loadToolFlags().hideAll,
  setHideAll: (hideAll) => {
    saveToolFlags({ hideAll })
    set({ hideAll })
  },
  drawings: [],
  drawingsBySymbol: {},
  past: [],
  future: [],
  selectedId: null,
  selectedIds: [],
  selectDrawing: (id) => set({ selectedId: id, selectedIds: id ? [id] : [] }),
  selectAllDrawings: (lockedOnly) =>
    set((state) => {
      const ids = state.drawings
        .filter((d) => d.visible !== false && (lockedOnly ? !!d.locked : !d.locked))
        .map((d) => d.id)
      return { selectedIds: ids, selectedId: ids[0] ?? null }
    }),
  removeUnlockedDrawings: () =>
    set((state) => {
      const next = state.lockAll ? state.drawings : state.drawings.filter((d) => !!d.locked)
      if (next.length === state.drawings.length) return state
      return {
        drawings: next,
        past: [...state.past.slice(-49), state.drawings],
        future: [],
        selectedId: null,
        selectedIds: []
      }
    }),
  removeDrawings: (ids) =>
    set((state) => ({
      drawings: state.lockAll
        ? state.drawings
        : state.drawings.filter((d) => !ids.includes(d.id) || d.locked),
      past: [...state.past.slice(-49), state.drawings],
      future: [],
      selectedId: null,
      selectedIds: []
    })),
  toggleLockedMany: (ids) =>
    set((state) => {
      const lock = state.drawings.some((d) => ids.includes(d.id) && !d.locked)
      return {
        drawings: state.drawings.map((d) => (ids.includes(d.id) ? { ...d, locked: lock } : d))
      }
    }),
  commitDrawing: (id, next) =>
    set((state) => ({
      drawings: state.drawings.map((d) => (d.id === id ? next : d)),
      past: [...state.past.slice(-49), state.drawings],
      future: [],
      lastStyles: rememberStyle(state.lastStyles, next.tool, next.color, next.style)
    })),
  drawingSettingsId: null,
  setDrawingSettingsId: (drawingSettingsId) => set({ drawingSettingsId }),
  drawingTemplates: [],
  lastStyles: loadLastStyles(),
  defaultTemplates: {},
  saveTemplate: (tool, name, color, style) =>
    set((state) => {
      const clean = name.trim() || 'Template'
      const existing = state.drawingTemplates.find((t) => t.tool === tool && t.name === clean)
      const tpl: DrawingTemplate = {
        id: existing?.id ?? 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: clean,
        tool,
        color,
        style: structuredClone(style)
      }
      return {
        drawingTemplates: existing
          ? state.drawingTemplates.map((t) => (t.id === existing.id ? tpl : t))
          : [...state.drawingTemplates, tpl]
      }
    }),
  deleteTemplate: (id) =>
    set((state) => {
      const defaults = { ...state.defaultTemplates }
      for (const k of Object.keys(defaults)) if (defaults[k] === id) delete defaults[k]
      return {
        drawingTemplates: state.drawingTemplates.filter((t) => t.id !== id),
        defaultTemplates: defaults
      }
    }),
  setDefaultTemplate: (tool, id) =>
    set((state) => {
      const defaults = { ...state.defaultTemplates }
      if (id) defaults[tool] = id
      else delete defaults[tool]
      return { defaultTemplates: defaults }
    }),
  reorderTemplate: (tool, from, to) =>
    set((state) => {
      const own = state.drawingTemplates.filter((t) => t.tool === tool)
      if (from === to || from < 0 || to < 0 || from >= own.length || to >= own.length) return {}
      const [moved] = own.splice(from, 1)
      own.splice(to, 0, moved)
      let k = 0
      return {
        drawingTemplates: state.drawingTemplates.map((t) => (t.tool === tool ? own[k++] : t))
      }
    }),
  addDrawing: (d) =>
    set((state) => {
      const look = newDrawingLook(state, d.tool, d.color)
      return {
        drawings: [
          ...state.drawings,
          {
            ...d,
            color: look.color,
            style: { ...look.style, ...(d.style ?? {}) }
          }
        ],
        past: [...state.past.slice(-49), state.drawings],
        future: [],
        selectedId: d.id
      }
    }),
  updateDrawing: (id, updater) =>
    set((state) => {
      let last = state.lastStyles
      const drawings = state.drawings.map((d) => {
        if (d.id !== id) return d
        const n = updater(d)
        if (n.color !== d.color || n.style !== d.style) {
          last = rememberStyle(last, n.tool, n.color, n.style)
        }
        return n
      })
      return { drawings, lastStyles: last }
    }),
  removeDrawing: (id) =>
    set((state) => ({
      drawings: state.lockAll
        ? state.drawings
        : state.drawings.filter((d) => d.id !== id || d.locked),
      past: [...state.past.slice(-49), state.drawings],
      future: [],
      selectedId: null
    })),
  toggleVisible: (id) =>
    set((state) => ({
      drawings: state.drawings.map((d) =>
        d.id === id ? { ...d, visible: !(d.visible ?? true) } : d
      )
    })),
  toggleLocked: (id) =>
    set((state) => ({
      drawings: state.drawings.map((d) => (d.id === id ? { ...d, locked: !d.locked } : d))
    })),
  updateStyle: (id, style) =>
    set((state) => {
      const drawings = state.drawings.map((d) =>
        d.id === id
          ? {
              ...d,
              style: {
                width: d.style?.width ?? 2,
                dash: d.style?.dash ?? false,
                ...d.style,
                ...style
              }
            }
          : d
      )
      const nd = drawings.find((d) => d.id === id)
      return {
        drawings,
        lastStyles: nd
          ? rememberStyle(state.lastStyles, nd.tool, nd.color, nd.style)
          : state.lastStyles
      }
    }),
  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state
      const prev = state.past[state.past.length - 1]
      return {
        drawings: prev,
        past: state.past.slice(0, -1),
        future: [state.drawings, ...state.future.slice(0, 49)],
        selectedId: null
      }
    }),
  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state
      const next = state.future[0]
      return {
        drawings: next,
        future: state.future.slice(1),
        past: [...state.past.slice(-49), state.drawings],
        selectedId: null
      }
    }),
  clearAll: () =>
    set((state) => ({
      drawings: state.lockAll ? state.drawings : state.drawings.filter((d) => d.locked),
      past: [...state.past.slice(-49), state.drawings],
      future: [],
      selectedId: null,
      selectedIds: []
    }))
}))

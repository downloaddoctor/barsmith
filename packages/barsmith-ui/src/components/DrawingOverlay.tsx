import { COLOR } from '../state/tokens'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { createProjection, fractionPrice } from '@barsmith/chart-engine'
import type { Bar, Viewport } from '@barsmith/chart-engine'
import { useStore, drawingId } from '../state/store'
import type { Drawing, DrawingPoint, ToolType } from '../state/store'
import { TOOL_LABELS } from './toolMeta'
import { DrawingToolbar } from './DrawingToolbar'
import { TOOL_CAPS, resolveStyle } from '../state/drawingStyle'
import { newDrawingLook } from '../state/store'
import { BIG, lsLevels, pointInPoly, distToSegment, buildGeometry } from './drawing/geometry'
import { outlinedText, paintText, paintTips } from './drawing/canvasNodes'
import { ScenePaint, cssColor } from './SceneCanvas'
import { buildHandleDefs } from './drawing/handles'
import type { DragState, HDef, Px } from './drawing/types'

const COLORS = [COLOR.accent, COLOR.warn, COLOR.up, COLOR.down, COLOR.purple]
const THREE_POINT_TOOLS: ReadonlySet<ToolType> = new Set(['channel'])

export function DrawingOverlay({ viewport, bars }: { bars: Bar[]; viewport: Viewport }) {
  const tool = useStore((s) => s.tool)
  const drawings = useStore((s) => s.drawings)
  const selectedId = useStore((s) => s.selectedId)
  const selectedIds = useStore((s) => s.selectedIds)
  const selectDrawing = useStore((s) => s.selectDrawing)
  const addDrawing = useStore((s) => s.addDrawing)
  const updateDrawing = useStore((s) => s.updateDrawing)
  const barSec =
    bars.length > 1 ? bars[bars.length - 1].time - bars[bars.length - 2].time || 60 : 60
  const removeDrawing = useStore((s) => s.removeDrawing)
  const setDrawingSettingsId = useStore((s) => s.setDrawingSettingsId)
  const lockAll = useStore((s) => s.lockAll)
  const handleBg = useStore((s) => s.canvasSettings.background)
  const magnetSet = useStore((s) => s.magnet)
  const ctrlDown = useStore((s) => s.ctrlDown)
  // Holding Ctrl suspends the magnet; it comes back on release.
  // Ctrl held flips the magnet: off becomes weak, weak/strong become off
  const magnet = ctrlDown ? (magnetSet === 'off' ? 'weak' : 'off') : magnetSet
  const setTool = useStore((s) => s.setTool)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)

  const wrapRef = useRef<HTMLDivElement>(null)
  const finishRef = useRef<() => void>(() => {})
  const dragPushedRef = useRef(false)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [draft, setDraft] = useState<DrawingPoint[]>([])
  const [preview, setPreview] = useState<DrawingPoint | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [hoverHit, setHoverHit] = useState<{
    id: string
    kind: 'handle' | 'move'
    index: number
  } | null>(null)

  // Tell the chart crosshair when an existing drawing is being moved/resized (magnet applies then).
  const dragging = drag !== null
  // layout effect: the top canvas must exist in the same frame the dragged drawing leaves the scene layer
  useLayoutEffect(() => {
    useStore.setState({ drawingDrag: dragging })
    return () => useStore.setState({ drawingDrag: false })
  }, [dragging])

  const width = box.width
  const height = box.height
  const span = viewport.right - viewport.left || 1

  const proj = useMemo(() => createProjection(width, height, viewport), [width, height, viewport])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    // flushSync: the drawings must re-project in the same frame as the resize, not one frame later
    const ro = new ResizeObserver(() => {
      const next = { width: el.clientWidth, height: el.clientHeight }
      flushSync(() =>
        setBox((prev) => (prev.width === next.width && prev.height === next.height ? prev : next))
      )
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The overlay swallows wheel events over drawings and while a tool is active: replay them on the
  // chart canvas so zoom and pan behave exactly as on empty chart.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const canvas = document
        .elementsFromPoint(e.clientX, e.clientY)
        .find((node) => node instanceof HTMLCanvasElement && !!node.dataset.renderer)
      canvas?.dispatchEvent(new WheelEvent('wheel', e))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Reset a half-baked draft and commit any pending text edit when the tool changes.
  useEffect(() => {
    setDraft([])
    setPreview(null)
    if (editingId) {
      updateDrawing(editingId, (d) => ({ ...d, text: editText }))
      setEditingId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
      if (useStore.getState().drawingSettingsId) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault()
          redo()
        } else {
          e.preventDefault()
          undo()
        }
        return
      }
      if (e.key === 'Enter' && useStore.getState().tool === 'path') {
        e.preventDefault()
        finishRef.current()
        return
      }
      if (e.key === 'Escape') {
        setDraft([])
        setPreview(null)
        setEditingId(null)
        useStore.getState().setTool('cursor')
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        (e.key === 'Delete' || e.key === 'Backspace')
      ) {
        const st = useStore.getState()
        const ids = (
          st.selectedIds.length > 0 ? st.selectedIds : st.selectedId ? [st.selectedId] : []
        ).filter((id) => st.drawings.some((d) => d.id === id))
        if (ids.length > 0) st.removeDrawings(ids)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [removeDrawing, undo, redo])

  // Ctrl held = magnet suspended (store.ctrlDown, read by snapData and the chart crosshair).
  useEffect(() => {
    const set = (v: boolean) => {
      if (useStore.getState().ctrlDown !== v) useStore.setState({ ctrlDown: v })
    }
    const onKeyMod = (e: KeyboardEvent) => set(e.ctrlKey || e.metaKey)
    const onBlur = () => set(false)
    window.addEventListener('keydown', onKeyMod)
    window.addEventListener('keyup', onKeyMod)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyMod)
      window.removeEventListener('keyup', onKeyMod)
      window.removeEventListener('blur', onBlur)
      set(false)
    }
  }, [])

  const toPx = (p: DrawingPoint): Px => ({ x: proj.x(p.time), y: proj.y(p.price) })

  const toData = (x: number, y: number): DrawingPoint | null => {
    if (width <= 0 || height <= 0) return null
    return {
      time: viewport.left + (x / width) * span,
      price: fractionPrice(viewport, 1 - y / height)
    }
  }

  // Magnet: snap to the nearest bar open/high/low/close. Weak snaps only within ~14px;
  // strong always snaps to the nearest bar and OHLC level.
  const snapData = (x: number, y: number): DrawingPoint | null => {
    const raw = toData(x, y)
    if (!raw || magnet === 'off' || bars.length === 0) return raw
    const last = bars[bars.length - 1]
    const step = bars.length > 1 ? last.time - bars[bars.length - 2].time : 0
    if (step > 0 && raw.time > last.time + step / 2) {
      // future area: no candles to attract to, so snap time to the next bar slots (price stays free)
      const slot = last.time + Math.round((raw.time - last.time) / step) * step
      if (magnet === 'weak' && Math.abs(proj.x(slot) - x) > 14) return raw
      return { time: slot, price: raw.price }
    }
    let lo = 0
    let hi = bars.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (bars[mid].time < raw.time) lo = mid + 1
      else hi = mid
    }
    if (lo > 0 && raw.time - bars[lo - 1].time < bars[lo].time - raw.time) lo--
    const b = bars[lo]
    const bx = proj.x(b.time)
    let bestPrice = b.close
    let bestDy = Infinity
    for (const pr of [b.open, b.high, b.low, b.close]) {
      const dyp = Math.abs(proj.y(pr) - y)
      if (dyp < bestDy) {
        bestDy = dyp
        bestPrice = pr
      }
    }
    if (magnet === 'weak' && Math.hypot(bx - x, bestDy) > 14) return raw
    return { time: b.time, price: bestPrice }
  }

  // Track the pointer so the preview can be re-snapped when Ctrl or the magnet changes without a mouse move.
  const lastPtrRef = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const wrap = wrapRef.current
      if (!wrap) return
      const r = wrap.getBoundingClientRect()
      lastPtrRef.current = { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [])
  useEffect(() => {
    const p = lastPtrRef.current
    if (p && draft.length > 0) setPreview(snapData(p.x, p.y))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [magnet])

  const getXY = (e: { clientX: number; clientY: number }) => {
    const rect = wrapRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  // Handles per drawing: circles = corners, squares = edge midpoints (resize one side).
  // Rect and channel get that layout; other tools get one rounded square per point.
  const handleDefs = (d: Drawing): HDef[] => buildHandleDefs(d, toPx, toData)

  const hitTest = (x: number, y: number, includeLocked = false) => {
    for (let di = drawings.length - 1; di >= 0; di--) {
      const d = drawings[di]
      if (d.visible === false || ((d.locked || lockAll) && !includeLocked)) continue
      if (d.points.length === 0) continue
      const px = d.points.map(toPx)

      const hs = handleDefs(d)
      for (let i = 0; i < hs.length; i++) {
        if (Math.hypot(hs[i].x - x, hs[i].y - y) <= 18) {
          return { id: d.id, kind: 'handle' as const, index: i }
        }
      }

      if ((d.tool === 'dateprice' || d.tool === 'long' || d.tool === 'short') && px.length >= 2) {
        const a = px[0]
        const b = px[1]
        const isLs = d.tool === 'long' || d.tool === 'short'
        const ls = isLs ? lsLevels(d.tool, a.y, b.y, px[2]?.y) : null
        const by = ls ? ls.tgt : b.y
        const sy = ls ? ls.stp : b.y
        const hExt = resolveStyle(d).extend
        const xMin = hExt === 'left' || hExt === 'both' ? -BIG : Math.min(a.x, b.x)
        const xMax = hExt === 'right' || hExt === 'both' ? width + BIG : Math.max(a.x, b.x)
        if (x >= xMin && x <= xMax && y >= Math.min(a.y, by, sy) && y <= Math.max(a.y, by, sy)) {
          return { id: d.id, kind: 'move' as const, index: -1 }
        }
        continue
      }

      const hg = buildGeometry(d.tool, px, width, height, resolveStyle(d))
      for (const s of hg.segs) {
        if (distToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= 22) {
          return { id: d.id, kind: 'move' as const, index: -1 }
        }
      }
      for (const f of hg.fills) {
        if (d.tool !== 'rect' && pointInPoly(x, y, f.pts)) {
          return { id: d.id, kind: 'move' as const, index: -1 }
        }
      }
    }
    return null
  }

  // Cursor mode: the overlay is click-through until the pointer is over a drawing (no SVG hit shapes needed).
  const hitRef = useRef(hitTest)
  hitRef.current = hitTest
  useEffect(() => {
    if (!(tool === 'cursor' || tool === 'crosshair') || drag) return
    const onMove = (e: PointerEvent) => {
      const wrap = wrapRef.current
      if (!wrap) return
      const r = wrap.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      const h = x < 0 || y < 0 || x > r.width || y > r.height ? null : hitRef.current(x, y, true)
      setHoverHit((prev) =>
        prev?.id === h?.id && prev?.kind === h?.kind && prev?.index === h?.index ? prev : h
      )
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [tool, drag])

  // Touch has no hover, so the overlay is still click-through when a finger lands on a drawing:
  // claim that press here, before it reaches the chart canvas and starts a pan.
  const hitLayerRef = useRef<HTMLDivElement>(null)
  const downRef = useRef<(e: ReactPointerEvent<HTMLDivElement>) => void>(() => {})
  useEffect(() => {
    if (!(tool === 'cursor' || tool === 'crosshair')) return
    const onDown = (e: PointerEvent) => {
      const wrap = wrapRef.current
      const layer = hitLayerRef.current
      if (!wrap || !layer || e.pointerType !== 'touch' || !e.isPrimary) return
      if (!(e.target instanceof HTMLCanvasElement)) return
      const r = wrap.getBoundingClientRect()
      if (!hitRef.current(e.clientX - r.left, e.clientY - r.top, true)) return
      e.stopPropagation()
      downRef.current({
        clientX: e.clientX,
        clientY: e.clientY,
        button: e.button,
        pointerId: e.pointerId,
        currentTarget: layer,
        preventDefault: () => e.preventDefault()
      } as unknown as ReactPointerEvent<HTMLDivElement>)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [tool])

  const commitDraft = (final: DrawingPoint) => {
    if (draft.length === 0) return
    setEditingId(null)
    const newPoints = THREE_POINT_TOOLS.has(tool)
      ? [draft[0], draft[1] ?? final, final]
      : [draft[0], final]
    setDraft([])
    setPreview(null)
    addDrawing({
      id: drawingId(),
      tool,
      points: newPoints,
      color: COLORS[drawings.length % COLORS.length]
    })
    setTool('cursor')
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const { x, y } = getXY(e)
    const raw = toData(x, y)
    if (!raw) return
    const data = raw

    // Right button never places a point; the context menu handler cancels the tool.
    if (e.button === 2 && tool !== 'cursor' && tool !== 'crosshair') return

    if (editingId) {
      updateDrawing(editingId, (d) => ({ ...d, text: editText }))
      setEditingId(null)
    }

    if (tool !== 'cursor' && tool !== 'crosshair') {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      const data = snapData(x, y) ?? raw
      const color = COLORS[drawings.length % COLORS.length]

      if (tool === 'path') {
        setDraft([...draft, data])
        setPreview(data)
        return
      }

      if (tool === 'hline' || tool === 'vline') {
        addDrawing({ id: drawingId(), tool, points: [data], color })
        setTool('cursor')
        return
      }

      if (THREE_POINT_TOOLS.has(tool)) {
        if (draft.length < 2) {
          const next = [...draft, data]
          setDraft(next)
          setPreview(data)
        } else {
          commitDraft(data)
        }
        return
      }

      if (draft.length === 0) {
        setDraft([data])
        setPreview(data)
      } else {
        commitDraft(data)
      }
      return
    }

    const hit = hitTest(x, y, true)
    if (hit) {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      const st0 = useStore.getState()
      const inGroup = st0.selectedIds.length > 1 && st0.selectedIds.includes(hit.id)
      if (!inGroup) selectDrawing(hit.id)
      const d = drawings.find((dd) => dd.id === hit.id)
      if (d && !d.locked && !lockAll) {
        setDrag({
          type: inGroup ? 'move' : hit.kind,
          id: hit.id,
          index: hit.index,
          startXY: { x, y },
          points: d.points.map((p) => ({ ...p })),
          startPoint: data,
          group: inGroup
            ? drawings
                .filter((dd) => st0.selectedIds.includes(dd.id) && !dd.locked)
                .map((dd) => ({ id: dd.id, points: dd.points.map((p) => ({ ...p })) }))
            : undefined
        })
      }
      return
    }
    selectDrawing(null)
  }

  downRef.current = handlePointerDown

  const finishPath = () => {
    let pts = draft
    if (pts.length >= 2) {
      const a = toPx(pts[pts.length - 1])
      const b = toPx(pts[pts.length - 2])
      if (Math.hypot(a.x - b.x, a.y - b.y) < 4) pts = pts.slice(0, -1)
    }
    setDraft([])
    setPreview(null)
    if (pts.length >= 2) {
      addDrawing({
        id: drawingId(),
        tool: 'path',
        points: pts,
        color: COLORS[drawings.length % COLORS.length]
      })
    }
    setTool('cursor')
  }
  finishRef.current = finishPath

  const handleDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (tool === 'path') {
      finishPath()
      return
    }
    if (tool !== 'cursor' && tool !== 'crosshair') return
    const { x, y } = getXY(e)
    const hit = hitTest(x, y, true)
    if (hit) {
      selectDrawing(hit.id)
      setDrawingSettingsId(hit.id)
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const { x, y } = getXY(e)

    if (tool !== 'cursor' && tool !== 'crosshair') {
      if (draft.length > 0) setPreview(snapData(x, y))
      return
    }

    if (!drag) {
      const h = hitTest(x, y, true)
      setHoverHit((prev) =>
        prev?.id === h?.id && prev?.kind === h?.kind && prev?.index === h?.index ? prev : h
      )
      return
    }

    const data = toData(x, y)
    if (!data) return

    if (!dragPushedRef.current) {
      dragPushedRef.current = true
      useStore.setState((s) => ({ past: [...s.past.slice(-49), s.drawings], future: [] }))
    }
    const dx = data.time - drag.startPoint.time
    const dy = data.price - drag.startPoint.price
    if (drag.group) {
      for (const g of drag.group) {
        const moved = g.points.map((p) => ({ time: p.time + dx, price: p.price + dy }))
        updateDrawing(g.id, (d) => ({ ...d, points: moved }))
      }
      return
    }
    const td = drawings.find((d) => d.id === drag.id)

    let next: DrawingPoint[]
    if (drag.type === 'handle') {
      next = td
        ? (handleDefs(td)[drag.index]?.apply(drag.points, snapData(x, y) ?? data) ?? drag.points)
        : drag.points
    } else if (td?.tool === 'hline') {
      next = drag.points.map((p) => ({ ...p, price: (snapData(x, y) ?? data).price }))
    } else if (td?.tool === 'vline') {
      next = drag.points.map((p) => ({ ...p, time: (snapData(x, y) ?? data).time }))
    } else {
      next = drag.points.map((p) => ({
        time: p.time + dx,
        price: p.price + dy
      }))
    }
    updateDrawing(drag.id, (d) => ({ ...d, points: next }))
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    dragPushedRef.current = false
    setDrag(null)
  }

  const geoOf = (
    kind: ToolType,
    pts: Px[],
    st: ReturnType<typeof resolveStyle>,
    selected: boolean
  ) =>
    buildGeometry(
      kind,
      pts,
      width,
      height,
      st,
      (y) => fractionPrice(viewport, 1 - y / height),
      (x) => viewport.left + (x / (width || 1)) * (viewport.right - viewport.left),
      barSec,
      selected
    )

  const isSelectedId = (id: string) =>
    id === selectedId || (selectedId !== null && selectedIds.includes(id))

  const paintShapes = (
    ctx: CanvasRenderingContext2D,
    geo: ReturnType<typeof buildGeometry>,
    st: ReturnType<typeof resolveStyle>,
    color: string,
    lineWidth: number
  ) => {
    for (const f of geo.fills) {
      ctx.globalAlpha = st.fillOpacity ?? 0.08
      ctx.fillStyle = cssColor(ctx, f.color ?? st.fillColor ?? color)
      ctx.beginPath()
      for (const p of f.pts) ctx.lineTo(p.x, p.y)
      ctx.closePath()
      ctx.fill()
    }
    ctx.globalAlpha = 1
    for (const s of geo.segs) {
      const dot = s.dot ?? !!st.dot
      const dash = s.dash ?? st.dash
      ctx.strokeStyle = cssColor(ctx, s.color ?? color)
      ctx.lineWidth = s.width ?? lineWidth
      ctx.lineCap = dot ? 'round' : 'butt'
      ctx.setLineDash(dot ? [1, 5] : dash ? [5, 4] : [])
      ctx.beginPath()
      ctx.moveTo(s.x1, s.y1)
      ctx.lineTo(s.x2, s.y2)
      ctx.stroke()
    }
    ctx.setLineDash([])
  }

  // real outcome of a long / short box: the closes after the entry, cut where the target or the stop was touched first
  const paintLsPath = (ctx: CanvasRenderingContext2D, d: Drawing, pts: Px[]) => {
    if ((d.tool !== 'long' && d.tool !== 'short') || pts.length < 2 || d.points.length < 2) return
    const long = d.tool === 'long'
    const lv = lsLevels(d.tool, pts[0].y, pts[1].y, pts[2]?.y)
    const priceOf = (y: number) => fractionPrice(viewport, 1 - y / height)
    const tp = priceOf(lv.tgt)
    const sp = priceOf(lv.stp)
    const entry = d.points[0].price
    if (tp === entry || sp === entry) return
    const t0 = Math.min(d.points[0].time, d.points[1].time)
    const t1 = Math.max(d.points[0].time, d.points[1].time)
    // the trade only starts once price has touched the entry; before that nothing is drawn
    const path: DrawingPoint[] = []
    let hit: 'target' | 'stop' | null = null
    for (const b of bars) {
      if (b.time < t0) continue
      if (b.time > t1) break
      const started = path.length > 0
      if (!started) {
        if (b.low > entry || b.high < entry) continue
        path.push({ ...d.points[0], time: b.time, price: entry })
      }
      const stopHit = long ? b.low <= sp : b.high >= sp
      const tgtHit = long ? b.high >= tp : b.low <= tp
      if (stopHit || tgtHit) {
        hit = stopHit ? 'stop' : 'target'
        path.push({ ...d.points[0], time: b.time, price: stopHit ? sp : tp })
        break
      }
      path.push({ ...d.points[0], time: b.time, price: b.close })
    }
    if (path.length < 2) return
    const color =
      hit === 'target' ? 'var(--c-up)' : hit === 'stop' ? 'var(--c-down)' : 'var(--c-fg)'
    const px = path.map(toPx)
    ctx.save()
    ctx.strokeStyle = cssColor(ctx, color)
    ctx.fillStyle = cssColor(ctx, color)
    // area between the entry line and the real price path
    ctx.globalAlpha = 0.22
    ctx.beginPath()
    px.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.lineTo(px[px.length - 1].x, px[0].y)
    ctx.lineTo(px[0].x, px[0].y)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1
    const end = px[px.length - 1]
    ctx.beginPath()
    ctx.arc(end.x, end.y, 3.5, 0, Math.PI * 2)
    ctx.fill()
    const endPrice = path[path.length - 1].price
    const pct = ((endPrice - entry) / entry) * 100 * (long ? 1 : -1)
    ctx.font = '10px ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.fillText(
      (hit === 'target' ? 'Target ' : hit === 'stop' ? 'Stop ' : 'Open ') +
        (pct >= 0 ? '+' : '') +
        pct.toFixed(2) +
        '%',
      end.x + 7,
      end.y - 6
    )
    ctx.restore()
  }

  const paintDrawing = (ctx: CanvasRenderingContext2D, d: Drawing) => {
    const st = resolveStyle(d)
    const pts = d.points.map(toPx)
    const isSel = isSelectedId(d.id)
    const geo = geoOf(d.tool, pts, st, isSel)
    paintShapes(ctx, geo, st, d.color, isSel ? st.width + 0.5 : st.width)
    paintLsPath(ctx, d, pts)
    ctx.font = '10px ui-monospace, monospace'
    for (const lb of geo.labels) {
      ctx.textAlign = lb.anchor === 'end' ? 'right' : 'left'
      outlinedText(ctx, lb.text, lb.x, lb.y, lb.color ?? 'var(--c-fg)')
    }
    paintTips(ctx, geo.tips)

    if (d.text && d.tool === 'rect' && pts.length === 2) {
      const fs = st.fontSize ?? 13
      const lines = d.text.split('\n').length
      const xl = Math.min(pts[0].x, pts[1].x)
      const xr = Math.max(pts[0].x, pts[1].x)
      const yt = Math.min(pts[0].y, pts[1].y)
      const yb = Math.max(pts[0].y, pts[1].y)
      const L = st.extend === 'left' || st.extend === 'both' ? 0 : xl
      const R = st.extend === 'right' || st.extend === 'both' ? width : xr
      const ha = st.hAlign ?? 'center'
      const va = st.vAlign ?? 'middle'
      const x = ha === 'left' ? L + 6 : ha === 'right' ? R - 6 : (L + R) / 2
      const y =
        va === 'top'
          ? yt + fs + 4
          : va === 'bottom'
            ? yb - 6 - (lines - 1) * fs * 1.2
            : (yt + yb) / 2 - ((lines - 1) * fs * 1.2) / 2 + fs * 0.35
      paintText(
        ctx,
        d.text,
        x,
        y,
        ha === 'left' ? 'left' : ha === 'right' ? 'right' : 'center',
        d,
        st
      )
    } else if (d.text && TOOL_CAPS[d.tool].text && d.tool !== 'rect' && geo.segs.length > 0) {
      const s0 = geo.segs[0]
      const mx = Math.min(Math.max((s0.x1 + s0.x2) / 2, 24), Math.max(24, width - 24))
      paintText(ctx, d.text, mx, (s0.y1 + s0.y2) / 2 - 6, 'center', d, st)
    }
  }

  const paintHandles = (ctx: CanvasRenderingContext2D, d: Drawing) => {
    if (!(d.id === selectedId || selectedIds.includes(d.id))) return
    const locked = !!d.locked || lockAll
    const half = locked ? 3 : 5
    ctx.fillStyle = cssColor(ctx, handleBg)
    ctx.strokeStyle = cssColor(ctx, 'var(--c-accent)')
    ctx.lineWidth = 2
    for (const h of handleDefs(d)) {
      ctx.beginPath()
      if (h.shape === 'circle') ctx.arc(h.x, h.y, locked ? 3.5 : 5.5, 0, Math.PI * 2)
      else
        ctx.roundRect(
          h.x - half,
          h.y - half,
          half * 2,
          half * 2,
          h.shape === 'square' || locked ? 1 : 2
        )
      ctx.fill()
      ctx.stroke()
    }
  }

  const paintPreview = (ctx: CanvasRenderingContext2D) => {
    if (draft.length === 0 || !preview) return
    const look = newDrawingLook(useStore.getState(), tool, COLORS[drawings.length % COLORS.length])
    const geo = geoOf(tool, [...draft, preview].map(toPx), look.style, true)
    paintShapes(ctx, geo, look.style, look.color, look.style.width)
    paintTips(ctx, geo.tips)
  }

  const paintList = (ctx: CanvasRenderingContext2D, list: Drawing[]) => {
    for (const d of list) {
      ctx.save()
      paintDrawing(ctx, d)
      paintHandles(ctx, d)
      ctx.restore()
    }
  }

  // While dragging, only the moved drawings repaint (top layer); the rest stay on the scene layer.
  const draggedIds = drag ? new Set(drag.group ? drag.group.map((g) => g.id) : [drag.id]) : null

  const paintAll = (ctx: CanvasRenderingContext2D) => {
    if (width <= 0 || height <= 0) return
    paintList(
      ctx,
      draggedIds ? visibleDrawings.filter((d) => !draggedIds.has(d.id)) : visibleDrawings
    )
    paintPreview(ctx)
  }

  const paintDragged = (ctx: CanvasRenderingContext2D) => {
    if (width <= 0 || height <= 0 || !draggedIds) return
    paintList(
      ctx,
      visibleDrawings.filter((d) => draggedIds.has(d.id))
    )
  }

  const hideAll = useStore((s) => s.hideAll)
  const visibleDrawings = hideAll ? [] : drawings.filter((d) => d.visible !== false)
  const cursorActive = tool === 'cursor' || tool === 'crosshair'
  const drawingMode = !cursorActive
  const cursorFor = (id: string, kind: 'handle' | 'move', index: number): string => {
    const d = drawings.find((dd) => dd.id === id)
    if (!d) return 'default'
    if (d.locked || lockAll) return 'pointer'
    if (kind === 'move') {
      return d.tool === 'hline' ? 'ns-resize' : d.tool === 'vline' ? 'ew-resize' : 'pointer'
    }
    const h = handleDefs(d)[index]
    if (!h) return 'default'
    if (h.shape === 'square') {
      // long / short: the square on the right edge only moves sideways
      if ((d.tool === 'long' || d.tool === 'short') && index === 2) return 'ew-resize'
      return d.tool === 'rect' && index >= 6 ? 'ew-resize' : 'ns-resize'
    }
    if (d.tool === 'rect' && d.points.length >= 2) {
      const [a, b] = d.points.map(toPx)
      const left = h.x < (a.x + b.x) / 2
      const top = h.y < (a.y + b.y) / 2
      return left === top ? 'nwse-resize' : 'nesw-resize'
    }
    return 'grab'
  }
  const overlayCursor = drawingMode
    ? 'crosshair'
    : drag
      ? drag.type === 'move'
        ? 'grabbing'
        : cursorFor(drag.id, 'handle', drag.index)
      : hoverHit
        ? cursorFor(hoverHit.id, hoverHit.kind, hoverHit.index)
        : 'default'
  const editingDrawing = editingId ? drawings.find((d) => d.id === editingId) : null
  const editPos = editingDrawing ? toPx(editingDrawing.points[0]) : { x: 0, y: 0 }
  const selectedDrawing = selectedId ? drawings.find((d) => d.id === selectedId) : null
  // Fixed like the favorites bar: top-centre, just under it; never follows the drawing.
  const tbPos = { x: width / 2, y: 52 }

  return (
    <div
      ref={wrapRef}
      className="absolute inset-0"
      style={{ pointerEvents: drawingMode || drag || hoverHit ? 'auto' : 'none' }}
    >
      <ScenePaint z={50} paint={paintAll} />
      <ScenePaint z={0} paint={paintDragged} layer="top" />
      <div
        ref={hitLayerRef}
        className="absolute inset-0 touch-none select-none"
        style={{ cursor: overlayCursor }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => {
          if (tool === 'cursor' || tool === 'crosshair') return
          // Right click while drawing = Esc.
          e.preventDefault()
          setDraft([])
          setPreview(null)
          setEditingId(null)
          setTool('cursor')
        }}
      />

      {cursorActive &&
        drag === null &&
        selectedIds.length <= 1 &&
        selectedDrawing &&
        selectedDrawing.visible !== false &&
        selectedDrawing.points.length > 0 && (
          <DrawingToolbar key={selectedDrawing.id} d={selectedDrawing} x={tbPos.x} y={tbPos.y} />
        )}

      {editingDrawing && (
        <input
          autoFocus
          value={editText}
          onChange={(e) => setEditText(e.target.value)}
          onBlur={() => {
            updateDrawing(editingId!, (d) => ({ ...d, text: editText }))
            setEditingId(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              updateDrawing(editingId!, (d) => ({ ...d, text: editText }))
              setEditingId(null)
            }
            if (e.key === 'Escape') setEditingId(null)
          }}
          className="absolute z-10 w-40 rounded-md border border-[color:var(--c-accent)] bg-[color:var(--c-bg)] px-2 py-1 text-xs text-[color:var(--c-fg)] outline-none"
          style={{
            left: editPos.x,
            top: editPos.y,
            transform: 'translateY(-50%)',
            pointerEvents: 'auto'
          }}
        />
      )}

      {drawingMode && (
        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-[color:var(--c-bg)]/90 px-2.5 py-1 text-[11px] text-[color:var(--c-muted)] ring-1 ring-[color:var(--c-border)]">
          {TOOL_LABELS[tool]} —{' '}
          {tool === 'path'
            ? 'click to add points, double-click or Enter to finish'
            : THREE_POINT_TOOLS.has(tool)
              ? 'click 3 points'
              : 'click 2 points'}
        </div>
      )}
    </div>
  )
}

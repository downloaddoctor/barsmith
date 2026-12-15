import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { useStore } from '../state/store'
import type { CanvasSettings } from '../state/store'
import {
  ChartRenderer,
  fractionPrice,
  panPriceViewport,
  panViewport,
  zoomViewport
} from '@barsmith/chart-engine'
import type { Bar, ChartType, OverlaySpec, Viewport } from '@barsmith/chart-engine'
import { snapCrosshair } from '../chart/crosshairSnap'
import { ShadeContext, createShadeStore } from './shades'
import { openPriceMenu } from './CrosshairMenu'

/** Move the crosshair lines onto the pointer (null hides them); no React render, no canvas paint. */
function placeCrosshair(
  v: HTMLDivElement | null,
  h: HTMLDivElement | null,
  c: CrosshairState | null
): void {
  if (!v || !h) return
  if (!c) {
    v.style.display = 'none'
    h.style.display = 'none'
    return
  }
  v.style.display = 'block'
  h.style.display = 'block'
  v.style.transform = `translateX(${Math.round(c.x)}px)`
  h.style.transform = `translateY(${Math.round(c.y)}px)`
}

/** Phones only: there the crosshair appears on press-and-hold and stays until a tap. */
const isPhone = () => window.matchMedia('(max-width: 767px) and (pointer: coarse)').matches

interface CrosshairState {
  x: number
  y: number
  time: number
  price: number
}

interface ChartCanvasProps {
  bars: Bar[]
  viewport: Viewport
  onViewport: (vp: Viewport, opts?: { priceShift?: number }) => void
  chartType: ChartType
  interactive: boolean
  gridX: number[]
  gridY: number[]
  onCrosshair: (info: { time: number; price: number } | null) => void
  panStepSeconds: number
  /** painters registered on a scene canvas below the candles (bgcolor, fills) */
  under?: ReactNode
  overlays: OverlaySpec[]
  settings: CanvasSettings
}

export function ChartCanvas({
  bars,
  viewport,
  onViewport,
  chartType,
  interactive,
  gridX,
  gridY,
  onCrosshair,
  panStepSeconds,
  under,
  overlays,
  settings
}: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<ChartRenderer | null>(null)
  const vpRef = useRef(viewport)
  const barsRef = useRef(bars)
  // Volume pane is drawn only while a (visible) Volume indicator is on the chart.
  const showVolume = useStore((s) => s.indicators.some((i) => i.type === 'volume' && !i.hidden))
  const optionsRef = useRef({ chartType, gridX, gridY, overlays, settings, showVolume })
  const sizeCache = useRef({ width: 0, height: 0 })
  const dragRef = useRef<{ x: number; y: number; vp: Viewport } | null>(null)
  // Older history changes chart time of every bar (closeGaps): rebase a running drag so it keeps panning from the shifted view.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<number>).detail
      if (Number.isFinite(d)) {
        const v = vpRef.current
        vpRef.current = { ...v, left: v.left + d, right: v.right + d }
      }
      const drag = dragRef.current
      if (drag && Number.isFinite(d))
        drag.vp = { ...drag.vp, left: drag.vp.left + d, right: drag.vp.right + d }
      const pp = pendingPanRef.current
      if (pp && Number.isFinite(d))
        pendingPanRef.current = { ...pp, left: pp.left + d, right: pp.right + d }
    }
    window.addEventListener('barsmith:time-shift', h)
    return () => window.removeEventListener('barsmith:time-shift', h)
  }, [])
  const pendingShiftRef = useRef(0)
  // Drag pans are coalesced to one viewport update per animation frame: pointermove can
  // fire at 100+ Hz, but the chart only needs the latest pointer position each frame.
  // Flushing once per rAF keeps panning smooth without flooding React with state updates.
  const pendingPanRef = useRef<Viewport | null>(null)
  // touch: active fingers and the two-finger pinch that zooms time around the midpoint
  const touchRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ dist: number; vp: Viewport } | null>(null)
  const panRafRef = useRef(0)
  // Recent pointer samples (time, x) for release velocity; inertia keeps the chart gliding.
  const samplesRef = useRef<{ t: number; x: number }[]>([])
  const inertiaRef = useRef(0)
  // Vertical dead zone: a drag that is mostly horizontal never touches the price range (so AUTO survives);
  // once vertical movement passes VDEAD px it latches and the price pans from that point on.
  const vLatchRef = useRef<number | null>(null)
  const VDEAD = 28
  const stopInertia = () => {
    window.dispatchEvent(new Event('barsmith:cancel-glide'))
    if (inertiaRef.current) cancelAnimationFrame(inertiaRef.current)
    inertiaRef.current = 0
  }
  useEffect(() => stopInertia, [])
  // Crosshair lines are two divs moved by transform from refs: a mouse move renders no React and paints no canvas.
  const crossVRef = useRef<HTMLDivElement>(null)
  const crossHRef = useRef<HTMLDivElement>(null)
  // bgcolor and fill bands registered by the 'under' children; the WebGL pass draws them behind the candles
  const [shades] = useState(() =>
    createShadeStore(() => {
      dirtyRef.current = true
    })
  )
  // Ctrl + drag on empty chart = marquee (blue box) that selects every drawing it touches.
  const marqueeRef = useRef<{ x: number; y: number; base: string[] } | null>(null)
  // the box is moved by direct style writes (no React render per pointer move)
  const marqueeBoxRef = useRef<HTMLDivElement | null>(null)
  const [marqueeOn, setMarqueeOn] = useState(false)
  // mount-only ref: a React re-render must never rewrite the style the pointer handler set
  const marqueeElRef = useCallback((el: HTMLDivElement | null) => {
    marqueeBoxRef.current = el
    const mq = marqueeRef.current
    if (el && mq) {
      el.style.left = mq.x + 'px'
      el.style.top = mq.y + 'px'
      el.style.width = '0px'
      el.style.height = '0px'
    }
  }, [])

  // Keep mutable snapshots of the latest props so the render path can read
  // them without ever going through React's effect lifecycle.
  vpRef.current = viewport
  barsRef.current = bars
  optionsRef.current = { chartType, gridX, gridY, overlays, settings, showVolume }

  // Dirty flag + persistent rAF watcher: paints only when something actually changed.
  // Every prop mutation (bars, viewport, overlays, settings) flips the flag; the
  // watcher consumes it at most once per frame.
  const dirtyRef = useRef(true)
  const benchRef = useRef({ sum: 0, n: 0, max: 0 })
  const redrawNow = useCallback(() => {
    const r = rendererRef.current
    if (!r) return

    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect || rect.width < 1 || rect.height < 1) return

    // Only touch the drawing buffer when its size actually changed.
    const dpr = window.devicePixelRatio || 1
    const w = Math.round(rect.width * dpr)
    const h = Math.round(rect.height * dpr)
    if (sizeCache.current.width !== w || sizeCache.current.height !== h) {
      sizeCache.current = { width: w, height: h }
      r.resize()
    }

    const opts = optionsRef.current
    const rt0 = performance.now()
    r.render(barsRef.current, vpRef.current, {
      type: opts.chartType,
      grid: { x: opts.gridX, y: opts.gridY },
      background: opts.settings.background,
      transparent: true,
      gridColor: opts.settings.gridColor,
      hideGridX: !opts.settings.showGridX,
      hideGridY: !opts.settings.showGridY,
      showVolume: opts.showVolume,
      candle: {
        colorByPrev: opts.settings.colorByPrev,
        bodyOn: opts.settings.bodyOn,
        bodyUp: opts.settings.bodyUp,
        bodyDown: opts.settings.bodyDown,
        wickOn: opts.settings.wickOn,
        wickUp: opts.settings.wickUp,
        wickDown: opts.settings.wickDown
      },
      overlays: opts.overlays,
      shades: shades.flat,
      shadesRev: shades.rev
    })
    const rdt = performance.now() - rt0
    const bm = benchRef.current
    bm.sum += rdt
    bm.n++
    if (rdt > bm.max) bm.max = rdt
    dirtyRef.current = false
  }, [shades])
  const schedule = useCallback(() => {
    dirtyRef.current = true
  }, [])
  // Persistent rAF watcher: consumes the dirty flag at most once per frame. Unlike a
  // one-shot rAF scheduled from an effect, it cannot miss an invalidation that races
  // React's effect cleanup, so the canvas always catches up within a frame of the
  // first change (pan/zoom/range/resize). Idle frames skip the draw entirely.
  useEffect(() => {
    let rafId = 0
    const loop = () => {
      if (dirtyRef.current) redrawNow()
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafId)
  }, [redrawNow])
  // Public immediate redraw used by snapshot handler (needs synchronous paint before toDataURL).
  const redraw = useCallback(() => {
    redrawNow()
  }, [redrawNow])

  // Benchmark (?bench=1, combine with ?bars=100000): auto-pans for 5s, then reports average fps,
  // p95 and max frame time in an overlay, the console and window.__opbench.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('bench') !== '1') return
    let raf = 0
    let last = 0
    let t0 = 0
    let dir = 1
    const frames: number[] = []
    let btn: HTMLButtonElement | null = null
    const box = document.createElement('div')
    box.style.cssText =
      'position:fixed;right:8px;bottom:40px;z-index:99;background:var(--c-bg);color:var(--c-fg);font:11px monospace;padding:6px 8px;border:1px solid var(--c-border);white-space:pre'
    box.textContent = 'bench: warming up...'
    document.body.appendChild(box)
    const start = window.setTimeout(() => {
      const tick = (now: number) => {
        if (!t0) {
          t0 = now
          benchRef.current = { sum: 0, n: 0, max: 0 }
          delete (window as unknown as { __rprof?: unknown }).__rprof
          delete (window as unknown as { __prof?: unknown }).__prof
          delete (window as unknown as { __profNotes?: unknown }).__profNotes
        }
        if (last) frames.push(now - last)
        last = now
        const vp = vpRef.current
        const span = vp.right - vp.left
        if ((now - t0) % 2000 < 16) dir = -dir
        onViewport(panViewport(vp, dir * span * 0.004))
        if (now - t0 < 5000) {
          raf = requestAnimationFrame(tick)
          return
        }
        const sorted = [...frames].sort((a, b) => a - b)
        const avg = frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length)
        const rp = (window as unknown as { __rprof?: { n: number; sum: number; max: number } })
          .__rprof
        const res = {
          bars: barsRef.current.length,
          backend: rendererRef.current?.backend,
          frames: frames.length,
          renderCalls: benchRef.current.n,
          renderAvgMs: Number((benchRef.current.sum / Math.max(1, benchRef.current.n)).toFixed(2)),
          renderMaxMs: Number(benchRef.current.max.toFixed(1)),
          prof: (window as unknown as { __prof?: unknown }).__prof,
          notes: (window as unknown as { __profNotes?: unknown }).__profNotes,
          reactCommits: rp?.n ?? 0,
          reactAvgMs: Number(((rp?.sum ?? 0) / Math.max(1, rp?.n ?? 0)).toFixed(2)),
          reactMaxMs: Number((rp?.max ?? 0).toFixed(1)),
          avgFps: Math.round(1000 / avg),
          p95Ms: Number(sorted[Math.floor(sorted.length * 0.95)]?.toFixed(1)),
          maxMs: Number(sorted[sorted.length - 1]?.toFixed(1))
        }
        ;(window as unknown as { __opbench: unknown }).__opbench = res
        console.log('[Barsmith bench]', res)
        const text = JSON.stringify({ ...res, dpr: window.devicePixelRatio })
        btn = document.createElement('button')
        btn.textContent = 'Copy result'
        btn.style.cssText =
          'position:fixed;right:8px;bottom:12px;z-index:99;background:var(--c-bg);color:var(--c-fg);font:11px monospace;padding:4px 8px;border:1px solid var(--c-border);border-radius:6px;cursor:pointer'
        btn.onclick = () => {
          const done = () => {
            if (btn) btn.textContent = 'Copied'
          }
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).then(done, () => window.prompt('Copy:', text))
          } else window.prompt('Copy:', text)
        }
        document.body.appendChild(btn)
        box.style.cursor = 'pointer'
        box.title = 'Click to copy'
        box.onclick = () => btn?.click()
        box.textContent =
          'bench ' +
          res.backend +
          ' ' +
          res.bars +
          ' bars\navg ' +
          res.avgFps +
          ' fps\np95 ' +
          res.p95Ms +
          ' ms\nmax ' +
          res.maxMs +
          ' ms'
      }
      raf = requestAnimationFrame(tick)
    }, 2000)
    return () => {
      window.clearTimeout(start)
      cancelAnimationFrame(raf)
      box.remove()
      btn?.remove()
    }
  }, [onViewport])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = new ChartRenderer(canvas)
    rendererRef.current = renderer
    canvas.dataset.renderer = renderer.backend
    redraw()

    // Wheel input is accumulated per animation frame. Zoom applies it all at once (no inertia);
    // Shift+wheel pan eases out (25% of what is left per frame).
    let wheelRaf = 0
    let zoomLeft = 0
    let zoomAnchor = 0
    let panLeft = 0
    const wheelTick = () => {
      wheelRaf = 0
      const vp = vpRef.current
      if (!vp) {
        zoomLeft = 0
        panLeft = 0
        return
      }
      let next = vp
      const span = vp.right - vp.left || 1
      if (Math.abs(panLeft) > span * 1e-6) {
        const part = Math.abs(panLeft) < span * 2e-4 ? panLeft : panLeft * 0.25
        panLeft -= part
        next = panViewport(next, part)
      } else {
        panLeft = 0
      }
      if (zoomLeft !== 0) {
        const anchor = next.left + zoomAnchor * (next.right - next.left)
        next = zoomViewport(next, anchor, Math.exp(zoomLeft))
        zoomLeft = 0
      }
      if (next !== vp) onViewport({ ...next, top: vp.top, bottom: vp.bottom })
      if (panLeft !== 0) wheelRaf = requestAnimationFrame(wheelTick)
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const vp = vpRef.current
      if (!vp) return
      const rect = canvas.getBoundingClientRect()
      window.dispatchEvent(new Event('barsmith:cancel-glide'))
      if (e.shiftKey) {
        // Shift+wheel = horizontal pan. Distance per
        // wheel notch follows the Pan step selector, tripled while Shift is
        // held; positive deltaY scrolls toward newer bars.
        const steps = Math.max(1, Math.abs(e.deltaY) / 100)
        const dir = e.deltaY > 0 ? 1 : -1
        panLeft += dir * steps * panStepSeconds * 3
        if (!wheelRaf) wheelRaf = requestAnimationFrame(wheelTick)
        return
      }
      const px = e.clientX - rect.left
      zoomAnchor = px / rect.width
      zoomLeft +=
        Math.max(
          -300,
          Math.min(300, e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1))
        ) * (e.ctrlKey ? 0.002 : 0.0005)
      if (!wheelRaf) wheelRaf = requestAnimationFrame(wheelTick)
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })

    // Candles plus the script and drawing layers; the crosshair layer inside this component is left out.
    const composite = (): string => {
      redraw()
      const out = document.createElement('canvas')
      out.width = canvas.width
      out.height = canvas.height
      const g = out.getContext('2d')
      if (!g) return canvas.toDataURL('image/png')
      g.fillStyle = optionsRef.current.settings.background
      g.fillRect(0, 0, out.width, out.height)
      g.drawImage(canvas, 0, 0)
      const hostSel = ':scope > canvas[data-scene-host][data-layer="scene"]'
      let host = canvas.parentElement
      while (host && !host.querySelector(hostSel)) host = host.parentElement
      const layer = host?.querySelector(hostSel) as HTMLCanvasElement | null
      // the host canvas also covers the axes: crop its plot region (top-left, same size as the candle canvas)
      if (layer && layer.width && layer.height)
        g.drawImage(layer, 0, 0, out.width, out.height, 0, 0, out.width, out.height)
      return out.toDataURL('image/png')
    }

    // Snapshot (Ctrl+Alt+S): render and read the WebGL buffer in the same task so it is not blank.
    const onSnapshot = () => {
      const a = document.createElement('a')
      a.href = composite()
      a.download = 'barsmith-' + new Date().toISOString().replace(/[:.]/g, '-') + '.png'
      a.click()
    }
    window.addEventListener('barsmith:snapshot', onSnapshot)
    // MCP render_chart: hand the current canvas back as a data URL (same synchronous redraw as the snapshot).
    const onCapture = (e: Event) => {
      ;(e as CustomEvent<{ done: (url: string) => void }>).detail.done(composite())
    }
    window.addEventListener('barsmith:capture', onCapture)

    // ResizeObserver runs after layout and before paint, so redrawing here keeps the WebGL chart in the same frame as the scene canvas while a pane is dragged
    const handleResize = () => {
      schedule()
      redraw()
    }
    const observer = new ResizeObserver(handleResize)
    observer.observe(canvas)
    window.addEventListener('resize', handleResize)

    return () => {
      if (panRafRef.current) cancelAnimationFrame(panRafRef.current)
      observer.disconnect()
      window.removeEventListener('resize', handleResize)
      canvas.removeEventListener('wheel', onWheel)
      if (wheelRaf) cancelAnimationFrame(wheelRaf)
      window.removeEventListener('barsmith:snapshot', onSnapshot)
      window.removeEventListener('barsmith:capture', onCapture)
      renderer.destroy()
      rendererRef.current = null
    }
  }, [onViewport, schedule, redraw, panStepSeconds])
  // onViewport is now stable (App reads bars/displayBars via refs), so this effect no longer
  // recreates the renderer mid-pan — the previous teardown/re-init was the main drag stutter.

  // Invalidate whenever any render input changed.
  useLayoutEffect(() => {
    redrawNow()
  }, [bars, viewport, chartType, gridX, gridY, overlays, settings, showVolume, redrawNow])

  const lastPtrRef = useRef<{ x: number; y: number } | null>(null)
  const rerunRef = useRef<() => void>(() => {})
  // phone crosshair: where it is pinned, and the finger gesture that is moving or dismissing it
  const pinRef = useRef<{ x: number; y: number } | null>(null)
  const pinDragRef = useRef<{
    x: number
    y: number
    from: { x: number; y: number }
    moved: boolean
  } | null>(null)
  const hideRef = useRef<() => void>(() => {})
  const magnetMode = useStore((s) => s.magnet)
  const ctrlDown = useStore((s) => s.ctrlDown)
  const activeTool = useStore((s) => s.tool)
  // Crosshair tracks the pointer at window level so it keeps working while a drawing
  // tool is active (the drawing overlay sits above the canvas and swallows pointer events).
  // With a magnet on it snaps to the nearest bar OHLC level only while drawing or while moving/resizing a drawing; free movement stays unsnapped.
  useEffect(() => {
    const run = (cx: number, cy: number) => {
      const canvas = canvasRef.current
      const vp = vpRef.current
      if (!canvas || !vp) return
      const rect = canvas.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) return
      const x = cx - rect.left
      const y = cy - rect.top
      if (
        x >= 0 &&
        x <= rect.width &&
        y > rect.height &&
        document.elementFromPoint(cx, cy)?.closest('[data-subpane]')
      ) {
        const t = vp.left + (x / rect.width) * (vp.right - vp.left)
        const cv = crossVRef.current
        const ch = crossHRef.current
        if (cv && ch) {
          cv.style.display = 'block'
          cv.style.transform = 'translateX(' + Math.round(x) + 'px)'
          ch.style.display = 'none'
        }
        onCrosshair({ time: t, price: NaN })
        return
      }
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
        placeCrosshair(crossVRef.current, crossHRef.current, null)
        onCrosshair(null)
        return
      }
      const st = useStore.getState()
      const drawing = st.tool !== 'cursor' && st.tool !== 'crosshair'
      // Ctrl held flips the magnet: off becomes weak, weak/strong become off
      const eff = st.ctrlDown ? (st.magnet === 'off' ? 'weak' : 'off') : st.magnet
      const snap = eff !== 'off' && (drawing || st.drawingDrag)
      const {
        x: sx,
        y: sy,
        time,
        price
      } = snapCrosshair(vp, rect.width, rect.height, x, y, barsRef.current, eff, snap)
      placeCrosshair(crossVRef.current, crossHRef.current, { x: sx, y: sy, time, price })
      onCrosshair({ time, price })
    }
    // One crosshair update per frame: pointermove can fire at 100+ Hz and each run() sets
    // React state here and in App, so coalescing avoids re-rendering the tree per event.
    let moveRaf = 0
    const onMove = (e: PointerEvent) => {
      // on a phone a finger only drives the crosshair while drawing; otherwise the canvas pins it
      if (e.pointerType === 'touch' && isPhone()) {
        const st = useStore.getState()
        const drawing = st.tool !== 'cursor' && st.tool !== 'crosshair'
        if (!drawing && !st.drawingDrag) return
      }
      lastPtrRef.current = { x: e.clientX, y: e.clientY }
      if (moveRaf) return
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0
        const p = lastPtrRef.current
        if (p) run(p.x, p.y)
      })
    }
    rerunRef.current = () => {
      const p = lastPtrRef.current
      if (p) run(p.x, p.y)
    }
    const hide = () => {
      pinRef.current = null
      lastPtrRef.current = null
      placeCrosshair(crossVRef.current, crossHRef.current, null)
      onCrosshair(null)
    }
    hideRef.current = hide
    const onLeave = (e: Event) => {
      // lifting a finger also fires pointerleave; a phone keeps its pinned crosshair
      if ((e as PointerEvent).pointerType === 'touch' && isPhone()) return
      hide()
    }
    const onTouchEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && isPhone() && !pinRef.current) hide()
    }
    window.addEventListener('pointerup', onTouchEnd)
    window.addEventListener('pointercancel', onTouchEnd)
    window.addEventListener('pointermove', onMove)
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      if (moveRaf) cancelAnimationFrame(moveRaf)
      window.removeEventListener('pointerup', onTouchEnd)
      window.removeEventListener('pointercancel', onTouchEnd)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [onCrosshair])

  // Re-evaluate the snapped crosshair when magnet mode, tool, view or data change
  // without the pointer moving (e.g. toggling magnet, picking a tool, panning).
  useEffect(() => {
    rerunRef.current()
  }, [magnetMode, ctrlDown, activeTool, viewport, bars])

  // picking a drawing tool drops the pinned crosshair
  useEffect(() => {
    if (activeTool !== 'cursor' && activeTool !== 'crosshair' && pinRef.current) hideRef.current()
  }, [activeTool])

  const pinAt = (x: number, y: number) => {
    pinRef.current = { x, y }
    lastPtrRef.current = { x, y }
    rerunRef.current()
  }

  // touch has no right button: holding a finger still pins the crosshair on a phone
  // (its "+" button opens the price menu) and opens the price menu on wider touch screens
  const holdRef = useRef<{ timer: number; x: number; y: number } | null>(null)
  const clearHold = () => {
    if (holdRef.current) window.clearTimeout(holdRef.current.timer)
    holdRef.current = null
  }
  useEffect(() => clearHold, [])
  const startHold = (target: HTMLCanvasElement, x: number, y: number) => {
    const timer = window.setTimeout(() => {
      holdRef.current = null
      dragRef.current = null
      samplesRef.current = []
      if (isPhone()) {
        pinDragRef.current = { x, y, from: { x, y }, moved: true }
        pinAt(x, y)
        return
      }
      lastPtrRef.current = { x, y }
      rerunRef.current()
      openPriceMenu({
        defaultPrevented: false,
        target,
        clientX: x,
        clientY: y,
        preventDefault: () => {}
      } as unknown as Parameters<typeof openPriceMenu>[0])
    }, 500)
    holdRef.current = { timer, x, y }
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return
    clearHold()
    const pin = e.pointerType === 'touch' && isPhone() ? pinRef.current : null
    if (e.pointerType === 'touch' && e.isPrimary && !pin)
      startHold(e.currentTarget, e.clientX, e.clientY)
    if (e.pointerType === 'touch') {
      touchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touchRef.current.size === 2 && vpRef.current) {
        const [a, b] = [...touchRef.current.values()]
        pinchRef.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, vp: vpRef.current }
        pinDragRef.current = null
        dragRef.current = null
        samplesRef.current = []
        cancelAnimationFrame(panRafRef.current)
        panRafRef.current = 0
        pendingPanRef.current = null
        stopInertia()
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
    }
    if (pin) {
      // a pinned crosshair takes the finger: drag moves it, a tap hides it
      stopInertia()
      e.currentTarget.setPointerCapture(e.pointerId)
      pinDragRef.current = { x: e.clientX, y: e.clientY, from: pin, moved: false }
      return
    }
    const st = useStore.getState()
    if (e.ctrlKey || e.metaKey) {
      const r = e.currentTarget.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      const base = st.selectedIds.length > 0 ? st.selectedIds : st.selectedId ? [st.selectedId] : []
      if (st.drawingSettingsId) st.setDrawingSettingsId(null)
      e.currentTarget.setPointerCapture(e.pointerId)
      marqueeRef.current = { x, y, base }
      setMarqueeOn(true)
      return
    }
    if (st.selectedId || st.selectedIds.length > 0) st.selectDrawing(null)
    if (st.drawingSettingsId) st.setDrawingSettingsId(null)
    const vp = vpRef.current
    if (!vp) return
    stopInertia()
    samplesRef.current = []
    vLatchRef.current = null
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, vp }
    // Grab cursor while the chart is dragged (panned).
    e.currentTarget.style.cursor = 'grabbing'
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const hold = holdRef.current
    if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) clearHold()
    if (e.pointerType === 'touch' && touchRef.current.has(e.pointerId)) {
      touchRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const pinch = pinchRef.current
      if (pinch && touchRef.current.size >= 2) {
        const box = e.currentTarget.getBoundingClientRect()
        const [a, b] = [...touchRef.current.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
        if (box.width >= 1) {
          const mid = ((a.x + b.x) / 2 - box.left) / box.width
          const anchor = pinch.vp.left + mid * (pinch.vp.right - pinch.vp.left)
          const live = vpRef.current
          onViewport({
            ...zoomViewport(pinch.vp, anchor, pinch.dist / dist),
            top: live?.top ?? pinch.vp.top,
            bottom: live?.bottom ?? pinch.vp.bottom
          })
        }
        return
      }
    }
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return
    const pd = pinDragRef.current
    if (pd && e.pointerType === 'touch') {
      const dx = e.clientX - pd.x
      const dy = e.clientY - pd.y
      if (Math.hypot(dx, dy) > 8) pd.moved = true
      if (pd.moved)
        pinAt(
          Math.min(Math.max(pd.from.x + dx, rect.left), rect.right - 1),
          Math.min(Math.max(pd.from.y + dy, rect.top), rect.bottom - 1)
        )
      return
    }
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const vp = vpRef.current
    const mq = marqueeRef.current
    if (mq && vp && interactive) {
      const cx = Math.min(Math.max(x, 0), rect.width)
      const cy = Math.min(Math.max(y, 0), rect.height)
      const box = marqueeBoxRef.current
      if (box) {
        box.style.left = Math.min(mq.x, cx) + 'px'
        box.style.top = Math.min(mq.y, cy) + 'px'
        box.style.width = Math.abs(cx - mq.x) + 'px'
        box.style.height = Math.abs(cy - mq.y) + 'px'
      }
      const span = vp.right - vp.left || 1
      const t0 = vp.left + (Math.min(mq.x, cx) / rect.width) * span
      const t1 = vp.left + (Math.max(mq.x, cx) / rect.width) * span
      const pTop = fractionPrice(vp, 1 - Math.min(mq.y, cy) / rect.height)
      const pBot = fractionPrice(vp, 1 - Math.max(mq.y, cy) / rect.height)
      const st = useStore.getState()
      const hit = st.hideAll
        ? []
        : st.drawings
            .filter((d) => {
              if (d.visible === false || d.points.length === 0) return false
              const ts = d.points.map((p) => p.time)
              const ps = d.points.map((p) => p.price)
              const okT = d.tool === 'hline' || (Math.max(...ts) >= t0 && Math.min(...ts) <= t1)
              const okP = d.tool === 'vline' || (Math.max(...ps) >= pBot && Math.min(...ps) <= pTop)
              return okT && okP
            })
            .map((d) => d.id)
      const ids = Array.from(new Set([...mq.base, ...hit]))
      // write the store only when the hit set changed, so a drag does not re-render subscribers per move
      const cur = st.selectedIds
      if (cur.length !== ids.length || ids.some((id, i) => cur[i] !== id)) {
        useStore.setState({ selectedIds: ids, selectedId: ids[0] ?? null })
      }
      return
    }
    const drag = dragRef.current
    if (!drag || !vp || !interactive) return
    // Grab-and-move panning: horizontal drag pans time, vertical drag pans
    // price. Price-range zoom lives on the price axis only.
    const dxPx = e.clientX - drag.x
    const dyPx = e.clientY - drag.y
    const now = performance.now()
    samplesRef.current.push({ t: now, x: e.clientX })
    while (samplesRef.current.length > 2 && now - samplesRef.current[0].t > 100) {
      samplesRef.current.shift()
    }
    const span = drag.vp.right - drag.vp.left || 1
    const dt = (dxPx / rect.width) * span
    // dp = cumulative vertical drag since grab (price units); sent as priceShift so sticky AUTO
    // can judge it against the auto-fit range of the current time window.
    if (vLatchRef.current === null && Math.abs(dyPx) > VDEAD) vLatchRef.current = dyPx
    const dyEff = vLatchRef.current === null ? 0 : dyPx - vLatchRef.current
    const dp = (dyEff / rect.height) * (drag.vp.top - drag.vp.bottom || 1)
    pendingPanRef.current = panPriceViewport(panViewport(drag.vp, -dt), dp)
    pendingShiftRef.current = dp
    if (!panRafRef.current) {
      panRafRef.current = requestAnimationFrame(() => {
        panRafRef.current = 0
        const p = pendingPanRef.current
        const s = pendingShiftRef.current
        pendingPanRef.current = null
        if (p) onViewport(p, { priceShift: s })
      })
    }
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    clearHold()
    if (e.pointerType === 'touch') {
      touchRef.current.delete(e.pointerId)
      const pd = pinDragRef.current
      if (pd && !pinchRef.current) {
        pinDragRef.current = null
        if (!pd.moved && e.type === 'pointerup') hideRef.current()
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId)
        return
      }
      if (pinchRef.current) {
        if (touchRef.current.size < 2) pinchRef.current = null
        // the finger left over does not continue as a drag
        dragRef.current = null
        samplesRef.current = []
        e.currentTarget.style.cursor = ''
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId)
        return
      }
    }
    marqueeRef.current = null
    setMarqueeOn(false)
    e.currentTarget.style.cursor = ''
    if (panRafRef.current) {
      cancelAnimationFrame(panRafRef.current)
      panRafRef.current = 0
    }
    const pending = pendingPanRef.current
    const pendingShift = pendingShiftRef.current
    pendingPanRef.current = null
    const wasDrag = dragRef.current
    dragRef.current = null
    if (pending) onViewport(pending, { priceShift: pendingShift })
    // Inertia: continue horizontally with the release velocity and decay it smoothly.
    const sm = samplesRef.current
    samplesRef.current = []
    const width = e.currentTarget.getBoundingClientRect().width
    if (
      wasDrag &&
      interactive &&
      sm.length >= 2 &&
      width > 0 &&
      performance.now() - sm[sm.length - 1].t < 60
    ) {
      const a = sm[0]
      const b = sm[sm.length - 1]
      let v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0
      if (Math.abs(v) > 0.05) {
        let last = performance.now()
        const tick = () => {
          const t = performance.now()
          const dt = Math.min(48, t - last)
          last = t
          const cur = vpRef.current
          if (!cur) return
          const span = cur.right - cur.left || 1
          onViewport(panViewport(cur, -((v * dt) / width) * span))
          v *= Math.exp(-dt / 420)
          inertiaRef.current = Math.abs(v) > 0.01 ? requestAnimationFrame(tick) : 0
        }
        inertiaRef.current = requestAnimationFrame(tick)
      }
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  return (
    <div className="absolute inset-0" style={{ background: settings.background }}>
      <ShadeContext.Provider value={shades.api}>{under}</ShadeContext.Provider>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full cursor-crosshair touch-none select-none"
        role="img"
        aria-label="Price chart with OHLC bars; drag to pan, scroll to zoom"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      {marqueeOn && (
        <div
          ref={marqueeElRef}
          className="pointer-events-none absolute border border-[color:var(--c-accent)] bg-[color:var(--c-accent)]/15"
        />
      )}
      <div
        ref={crossVRef}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 top-0 z-[11] w-px"
        style={{
          display: 'none',
          backgroundImage: `repeating-linear-gradient(to bottom, ${settings.crosshairColor} 0 4px, transparent 4px 8px)`
        }}
      />
      <div
        ref={crossHRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 top-0 z-[11] h-px"
        style={{
          display: 'none',
          backgroundImage: `repeating-linear-gradient(to right, ${settings.crosshairColor} 0 4px, transparent 4px 8px)`
        }}
      />
    </div>
  )
}

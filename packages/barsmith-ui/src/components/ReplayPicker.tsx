import { useEffect, useRef, useState } from 'react'
import type { Viewport } from '@barsmith/chart-engine'
import { formatCrosshairTime } from '@barsmith/chart-engine'
import { useStore } from '../state/store'

const SCISSORS =
  '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>'
const CURSOR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(-90 12 12)" stroke="#000" stroke-width="4.5">' +
  SCISSORS +
  '</g><g transform="rotate(-90 12 12)" stroke="#fff" stroke-width="2">' +
  SCISSORS +
  '</g></svg>'
const CURSOR_CSS =
  '[data-replay-pick], [data-replay-pick] * { cursor: url("data:image/svg+xml,' +
  encodeURIComponent(CURSOR_SVG) +
  '") 12 12, crosshair !important }'

// Replay start picker: the user pans/zooms freely, the mouse pointer becomes scissors, a thick
// vertical cut line follows it, everything right of the line is dimmed (the future), and a blue
// 'Re:' time label sits on the time axis. A click (not a drag) sets where the replay starts.
// Esc cancels.
export function ReplayPicker({
  viewport,
  firstTime,
  lastTime
}: {
  viewport: Viewport
  firstTime: number
  lastTime: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const vpRef = useRef(viewport)
  vpRef.current = viewport
  const [hover, setHover] = useState<{ x: number; time: number } | null>(null)

  useEffect(() => {
    const el = ref.current
    const host = el?.parentElement
    if (!el || !host) return
    host.setAttribute('data-replay-pick', '')
    let down: { x: number; y: number } | null = null

    const locate = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        return null
      }
      if (!(e.target instanceof Node) || !host.contains(e.target)) return null
      if (e.target instanceof Element && e.target.closest('[data-replay-ui]')) return null
      const vp = vpRef.current
      const x = e.clientX - r.left
      const raw = vp.left + (x / (r.width || 1)) * (vp.right - vp.left)
      const time = Math.min(lastTime, Math.max(firstTime, Math.floor(raw / 60) * 60))
      return { x, time }
    }
    // touch has no hover: the cut line shows at once, a drag anywhere moves it (relative), a tap starts the replay
    const coarse = window.matchMedia('(pointer: coarse)').matches
    let press: { x: number; y: number; from: number; moved: boolean } | null = null
    let lineX = 0
    const place = (x: number) => {
      const r = el.getBoundingClientRect()
      const vp = vpRef.current
      lineX = Math.min(r.width, Math.max(0, x))
      const raw = vp.left + (lineX / (r.width || 1)) * (vp.right - vp.left)
      const time = Math.min(lastTime, Math.max(firstTime, Math.floor(raw / 60) * 60))
      setHover({ x: lineX, time })
      return time
    }
    if (coarse) place(el.getBoundingClientRect().width / 2)
    const start = (time: number) => {
      const st = useStore.getState()
      st.setLiveMode(false)
      st.setReplay({ active: true, playing: false, picking: false, time, start: time })
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (!press) return
        const dx = e.clientX - press.x
        if (!press.moved && Math.hypot(dx, e.clientY - press.y) < 8) return
        press.moved = true
        e.stopPropagation()
        e.preventDefault()
        place(press.from + dx)
        return
      }
      setHover(locate(e))
    }
    const onDown = (e: PointerEvent) => {
      down = locate(e) ? { x: e.clientX, y: e.clientY } : null
      if (e.pointerType === 'touch') {
        press =
          down && e.isPrimary ? { x: e.clientX, y: e.clientY, from: lineX, moved: false } : null
      }
    }
    const onUp = (e: PointerEvent) => {
      const d = down
      down = null
      if (e.pointerType === 'touch') {
        const pr = press
        press = null
        if (pr && !pr.moved) start(place(lineX))
        return
      }
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
      const hit = locate(e)
      if (!hit) return
      start(hit.time)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useStore.getState().setReplay({ picking: false })
    }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey)
    return () => {
      host.removeAttribute('data-replay-pick')
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey)
    }
  }, [firstTime, lastTime])

  const width = ref.current?.clientWidth ?? 0
  const coarse = window.matchMedia('(pointer: coarse)').matches

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 z-30">
      <style>{CURSOR_CSS}</style>
      {hover && (
        <>
          <div
            className="absolute bottom-0 right-0 top-0"
            style={{
              left: hover.x,
              background: 'var(--c-dim)'
            }}
          />
          <div
            className="absolute bottom-0 top-0 z-10 bg-[color:var(--c-accent)]"
            style={{ left: hover.x - 1.5, width: 3, boxShadow: '0 0 6px var(--c-accent)' }}
          />
          <div
            className="absolute top-full z-40 flex h-6 -translate-x-1/2 items-center whitespace-nowrap bg-[color:var(--c-accent)] px-2 text-[11px] font-semibold text-[color:var(--c-on-accent)]"
            style={{ left: Math.min(Math.max(hover.x, 90), Math.max(90, width - 90)) }}
          >
            {'Re: ' + formatCrosshairTime(hover.time, 0)}
          </div>
        </>
      )}
      <div
        className="absolute bottom-4 z-50 w-max max-w-[90%] -translate-x-1/2 rounded-md bg-[color:var(--c-bg)]/90 px-3 py-1.5 text-center text-xs text-[color:var(--c-fg)] ring-1 ring-[color:var(--c-accent)]"
        style={{ left: '50%' }}
      >
        {coarse
          ? 'Drag to move the line, tap to start the replay.'
          : 'Replay: pan the chart to where you want to start, then click that spot. Esc cancels.'}
        {coarse && (
          <button
            type="button"
            data-replay-ui
            className="pointer-events-auto ml-2 rounded-md border border-[color:var(--c-accent)] px-2 py-0.5"
            onClick={() => useStore.getState().setReplay({ picking: false })}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}

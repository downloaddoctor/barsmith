import { useEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import type { Bar, Viewport } from '@barsmith/chart-engine'
import { useStore } from '../state/store'
import { nativeStep } from '../bars/remoteData'
import type { Remote } from '../bars/barRepo'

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

// The candles scripts run on: a window that grows with the view, a saved anchor per symbol and interval, the plot
// offset, and the part up to the view's right end that the indicator runners get.
export function useScriptWindow(
  displayBars: Bar[],
  viewport: Viewport | null,
  dataKey: string,
  symbolName: string,
  timeframe: number,
  remoteRef: MutableRefObject<Remote | null>
) {
  const [scriptLen, setScriptLen] = useState(SCRIPT_INITIAL_BARS)
  // Series values are aligned to the END of the data: offset uses the bar count the
  // last script run actually saw, so prepending older history never shifts the plots.
  const scriptBarCount = useStore((s) => s.scriptBarCount)
  const scriptOffset = scriptBarCount
    ? Math.max(0, displayBars.length - scriptBarCount)
    : Math.max(0, Math.floor((displayBars.length - scriptLen) / 500) * 500)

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
  return { scriptOffset, scriptBars, runnerBars, scriptAnchorRef }
}

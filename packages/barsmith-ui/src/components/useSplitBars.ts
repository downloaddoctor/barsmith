import { useMemo, useRef } from 'react'
import type { Bar } from '@barsmith/chart-engine'
import { symKey, ORDER_TZ } from '../trading/orders'
import { useChartSplits } from '../trading/splits'
import type { Split } from '../trading/splits'

// ex-date midnight (broker clock) as epoch seconds
const exTime = (date: string) => Date.parse(date + 'T00:00:00Z') / 1000 - ORDER_TZ
const wall = (b: Bar) => b.rt ?? b.time

// a split is applied only when the candles still show its jump: a provider that already adjusts is never adjusted twice
function active(bars: Bar[], splits: Split[]): { at: number; ratio: number }[] {
  const out: { at: number; ratio: number }[] = []
  for (const s of splits) {
    const at = exTime(s.date)
    let i = 0
    let lo = 0
    let hi = bars.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (wall(bars[m]) < at) lo = m + 1
      else hi = m
    }
    i = lo
    // history that does not reach the ex-date needs the factor on all of it
    if (i <= 0) continue
    if (i >= bars.length) {
      out.push({ at, ratio: s.ratio })
      continue
    }
    const jump = Math.log(bars[i - 1].close / bars[i].open)
    const want = Math.log(s.ratio)
    if (Number.isFinite(jump) && Math.abs(jump - want) < Math.abs(jump))
      out.push({ at, ratio: s.ratio })
  }
  return out
}

/** Candles on the same split-adjusted scale as the imported orders: bars before an ex-date are divided by the ratio, volume multiplied. */
export function useSplitBars(bars: Bar[], symbol: string): Bar[] {
  const key = symKey(symbol.slice(symbol.indexOf(':') + 1))
  const list = useChartSplits(symbol, key)
  const cache = useRef<{ sig: string; seen: WeakMap<Bar, Bar> }>({ sig: '', seen: new WeakMap() })
  return useMemo(() => {
    const dbg = (window as unknown as { __splitDbg?: unknown }).__splitDbg
    void dbg
    if (!list || list.length === 0 || bars.length < 2) {
      ;(window as unknown as { __splitDbg?: unknown }).__splitDbg = {
        key,
        symbol,
        list: list ?? null,
        n: bars.length,
        why: 'no splits for key'
      }
      return bars
    }
    // the jump may sit away from the ex-date (stored raw history joined to freshly fetched adjusted bars): look for it anywhere
    const act: { at: number; ratio: number }[] = []
    for (const s of list) {
      const want = Math.log(s.ratio)
      let best = -1
      let err = 0.05
      for (let i = 1; i < bars.length; i++) {
        const jump = Math.log(bars[i - 1].close / bars[i].open)
        const e = Math.abs(jump - want)
        if (Number.isFinite(jump) && e < err) {
          err = e
          best = i
        }
      }
      if (best > 0) act.push({ at: wall(bars[best]), ratio: s.ratio })
    }
    const probe = list.map((s) => {
      const at = exTime(s.date)
      const i = bars.findIndex((b) => wall(b) >= at)
      return {
        date: s.date,
        at,
        i,
        prev: i > 0 ? { t: wall(bars[i - 1]), c: bars[i - 1].close } : null,
        next: i >= 0 ? { t: wall(bars[i]), o: bars[i].open } : null
      }
    })
    ;(window as unknown as { __splitDbg?: unknown }).__splitDbg = {
      probe,
      key,
      symbol,
      list,
      n: bars.length,
      first: bars[0]?.rt ?? bars[0]?.time,
      last: bars[bars.length - 1]?.rt ?? bars[bars.length - 1]?.time,
      act
    }
    if (act.length === 0) return bars
    const sig = key + '|' + act.map((a) => a.at + ':' + a.ratio).join(',')
    if (cache.current.sig !== sig) cache.current = { sig, seen: new WeakMap() }
    const seen = cache.current.seen
    const last = Math.max(...act.map((a) => a.at))
    const out = bars.slice()
    for (let i = 0; i < out.length; i++) {
      const b = out[i]
      if (wall(b) >= last) break
      let f = 1
      for (const a of act) if (wall(b) < a.at) f *= a.ratio
      if (f === 1) continue
      let adj = seen.get(b)
      if (!adj) {
        adj = {
          ...b,
          open: b.open / f,
          high: b.high / f,
          low: b.low / f,
          close: b.close / f,
          volume: b.volume === undefined ? undefined : b.volume * f
        }
        seen.set(b, adj)
      }
      out[i] = adj
    }
    return out
  }, [bars, list, key])
}

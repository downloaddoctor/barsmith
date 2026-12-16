import { apiFetch, wsTarget } from '../api'
import { finalize, toBar } from '../normalize'
import { openSocket } from './live'
import type { Bar } from '../types'
import type { FetchRange, LiveUpdate } from './types'

// Navia market data of the web client (seen in the HAR and probed by hand). Candles: GET
// https://napi.nscript.com:1001/?Interval=<code>&Symbol=<NSE_EQ_token|BSE_EQ_scripcode>&From&To&site=rocket, no login, needs the Origin of
// the web client; From, To and every t are IST wall-clock seconds (real epoch + 19800). Quotes: socket.io (EIO 4) on
// broadcast.navia.co.in:1805, event LTP, payload text 'NSE_EQ_9552 0 <ltp> <ltp> <qty> <istTime> ...'.
const IST = 19800
const DAY = 86400
const CANDLES = 'https://napi.nscript.com:1001/'

// [seconds, Interval code, longest window one request may span]: 1m over 30 days times out, 25 days answers
const STEPS: Array<[number, string, number]> = [
  [60, '1', 20 * DAY],
  [120, '2', 60 * DAY],
  [180, '3', 60 * DAY],
  [300, '5', 365 * DAY],
  [600, '10', 365 * DAY],
  [900, '15', 365 * DAY],
  [1800, '30', 730 * DAY],
  [3600, '60', 1500 * DAY],
  [7200, '120', 1500 * DAY],
  [14400, '240', 1500 * DAY],
  [86400, 'D', 3650 * DAY],
  [604800, 'W', 3650 * DAY]
]

/** Largest served interval (seconds) that is <= sec and divides it evenly. */
export function naviaStep(sec: number): number {
  let best = 60
  for (const [s] of STEPS) if (s <= sec && sec % s === 0) best = s
  return best
}

interface CandleJson {
  s?: string
  t?: number[]
  o?: number[]
  h?: number[]
  l?: number[]
  c?: number[]
  v?: number[]
}

/** Bars of the stock named `key` on the Navia hosts: 'NSE_EQ_9552' or 'BSE_EQ_541450' (exchange, EQ, token or scrip code). */
export async function fetchNaviaBars(key: string, r: FetchRange): Promise<Bar[]> {
  const step = naviaStep(r.interval ?? 60)
  const row = STEPS.find((x) => x[0] === step) ?? STEPS[0]
  const now = Math.floor(Date.now() / 1000)
  const end = Math.min(r.to, now)
  const spans: Array<[number, number]> = []
  for (let s = r.from; s < end; s += row[2]) spans.push([s, Math.min(end, s + row[2])])
  // newest window first, so a failure keeps an unbroken run up to the newest bar
  if (r.partial) spans.reverse()
  const bars: Bar[] = []
  for (const [start, stop] of spans) {
    const q =
      '?Interval=' +
      row[1] +
      '&Symbol=' +
      key +
      '&From=' +
      Math.floor(start + IST) +
      '&To=' +
      Math.ceil(stop + IST) +
      '&ts=' +
      now +
      '&site=rocket'
    let j: CandleJson
    try {
      const res = await apiFetch(
        'navia',
        CANDLES + q,
        { signal: r.signal },
        { auth: false, headers: { origin: 'https://web.navia.co.in' } }
      )
      if (!res.ok) throw new Error('Navia candles HTTP ' + res.status)
      j = (await res.json()) as CandleJson
    } catch (e) {
      if (!r.partial || bars.length === 0 || r.signal?.aborted) throw e
      break
    }
    const t = j.t ?? []
    // nothing at all in a window wider than any market closure: no older data exists
    if (!t.length && stop - start >= 10 * DAY) {
      r.onEnd?.('start')
      if (r.partial) break
    }
    for (let i = 0; i < t.length; i++) {
      const b = toBar(t[i] - IST, j.o?.[i], j.h?.[i], j.l?.[i], j.c?.[i], j.v?.[i])
      if (b) bars.push(b)
    }
    r.onProgress?.(bars.length)
  }
  bars.sort((a, b) => a.time - b.time)
  return finalize(bars, 0).bars
}

/** True during the NSE/BSE cash session (Mon-Fri 09:15-15:30 IST); holidays are not known. */
export function istOpen(): boolean {
  const d = new Date((Math.floor(Date.now() / 1000) + IST) * 1000)
  const day = d.getUTCDay()
  const m = d.getUTCHours() * 60 + d.getUTCMinutes()
  return day >= 1 && day <= 5 && m >= 555 && m < 930
}

/** One-shot prices: opens the quote socket, subscribes the keys and resolves with the first trade record of each (6 s at most). */
export function naviaSnapshot(
  keys: string[],
  signal?: AbortSignal
): Promise<Record<string, { price: number; changePct: number; time: number }>> {
  return new Promise((resolve) => {
    const out: Record<string, { price: number; changePct: number; time: number }> = {}
    if (!keys.length || typeof WebSocket === 'undefined') return resolve(out)
    let ws: WebSocket
    try {
      ws = new WebSocket(wsTarget('navia', '/socket.io/?EIO=4&transport=websocket'))
    } catch {
      return resolve(out)
    }
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        ws.close()
      } catch {
        // already closed
      }
      resolve(out)
    }
    const timer = setTimeout(finish, 6000)
    signal?.addEventListener('abort', finish)
    ws.onerror = finish
    ws.onclose = finish
    ws.onmessage = (e) => {
      const d = String(e.data)
      if (d === '2') ws.send('3')
      else if (d[0] === '0') ws.send('40')
      else if (d.startsWith('40')) {
        ws.send('42["LTP","CLEAR SYMBOLS"]')
        ws.send('42["LTP",' + JSON.stringify(JSON.stringify(keys)) + ']')
      } else if (d.startsWith('42')) {
        try {
          const m = JSON.parse(d.slice(2)) as [string, unknown]
          if (m[0] !== 'LTP' || typeof m[1] !== 'string') return
          // 'NSE_EQ_9552 0 ltp ltp qty istTime vol <sign> <abs change %> ...'
          const f = m[1].trim().split(/\s+/)
          if (f[1] !== '0' || !keys.includes(f[0])) return
          const price = Number(f[2])
          if (!(price > 0)) return
          const pct = Math.abs(Number(f[8]) || 0)
          out[f[0]] = { price, changePct: f[7] === '-' ? -pct : pct, time: Number(f[5]) - IST }
          if (keys.every((k) => out[k])) finish()
        } catch {
          // malformed frame
        }
      }
    }
  })
}

/** Last-price stream of one stock: engine.io handshake, then the LTP subscription of its key ('NSE_EQ_9552' / 'BSE_EQ_541450'). */
export function openNaviaLive(
  token: () => Promise<string>,
  onUpdate: (u: LiveUpdate) => void,
  onState: (up: boolean) => void
): () => void {
  let ws: WebSocket | null = null
  let id = ''
  return openSocket({
    url: () => wsTarget('navia', '/socket.io/?EIO=4&transport=websocket'),
    hello: (s) => {
      ws = s
      id = ''
    },
    message: (data) => {
      const d = String(data)
      // engine.io: server ping '2' is answered '3'; open packet '0{...}' is answered '40' (socket.io connect)
      if (d === '2') {
        ws?.send('3')
        return false
      }
      if (d[0] === '0') {
        ws?.send('40')
        return false
      }
      if (d.startsWith('40')) {
        const s = ws
        void token().then((t) => {
          if (!s || s !== ws || s.readyState !== 1) return
          id = t
          s.send('42["LTP","CLEAR SYMBOLS"]')
          s.send('42["LTP",' + JSON.stringify(JSON.stringify([id])) + ']')
        })
        return false
      }
      if (!d.startsWith('42')) return false
      const m = JSON.parse(d.slice(2)) as [string, unknown]
      if (m[0] !== 'LTP' || typeof m[1] !== 'string') return false
      // 'NSE_EQ_9552 0 181.33000 181.33000 1 1797434183 ...': type 0 = trade, price, qty, IST time
      const f = m[1].trim().split(/\s+/)
      if (f[0] !== id || f[1] !== '0') return false
      const price = Number(f[2])
      const time = Number(f[5]) - IST
      if (!(price > 0) || !(time > 0)) return false
      onUpdate({ price, time })
      return true
    },
    onState
  })
}

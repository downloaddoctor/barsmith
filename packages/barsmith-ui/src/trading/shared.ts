import { onCredentialChange } from '@barsmith/data-adapters'

// one request per key for every reader of a broker account (orders panel, chart overlay)
const cache = new Map<string, { at: number; ttl: number; data: Promise<unknown> }>()
// above this many entries, expired ones are swept on the next insert, so the map cannot grow without bound
const SWEEP_AT = 64

export function shared<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && now - hit.at < ttlMs) return hit.data as Promise<T>
  if (cache.size >= SWEEP_AT) {
    for (const [k, v] of cache) if (now - v.at >= v.ttl) cache.delete(k)
  }
  const data = load()
  cache.set(key, { at: now, ttl: ttlMs, data })
  data.catch(() => cache.delete(key))
  return data
}

// readers that keep a copy of a broker's data (chart overlay) reload when it is dropped, so nothing polls
const listeners = new Set<() => void>()

/** Calls fn after cached replies were dropped; returns the unsubscribe. */
export function onForget(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Drops the cached replies of one broker, so the next read asks again. */
export function forget(prefix: string): void {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key)
  for (const fn of listeners) fn()
}

// the account data an order can change (Upstox 'history' stays: it only holds past days)
const LIVE_KEYS = [
  'navia:',
  'upstox:positions',
  'upstox:holdings',
  'upstox:orderBook',
  'upstox:gttOrders',
  'upstox:trades'
]

/** An order was placed or cancelled: drop the account data now and once more after the fill had time to arrive. */
export function ordersChanged(): void {
  const drop = () => {
    for (const k of LIVE_KEYS) cache.forEach((_, key) => key.startsWith(k) && cache.delete(key))
    for (const fn of listeners) fn()
  }
  drop()
  setTimeout(drop, 3000)
}

// another login must not see the previous account's replies
onCredentialChange(() => cache.clear())

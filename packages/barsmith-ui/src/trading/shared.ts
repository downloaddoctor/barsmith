import { onCredentialChange } from '@barsmith/data-adapters'

// one request per key for every reader of a broker account (orders panel, chart overlay)
const cache = new Map<string, { at: number; data: Promise<unknown> }>()

export function shared<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as Promise<T>
  const data = load()
  cache.set(key, { at: Date.now(), data })
  data.catch(() => cache.delete(key))
  return data
}

/** Drops the cached replies of one broker, so the next read asks again. */
export function forget(prefix: string): void {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key)
}

// another login must not see the previous account's replies
onCredentialChange(() => cache.clear())

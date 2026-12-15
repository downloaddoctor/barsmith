// THE persistence layer. UI and stores never touch localStorage, sessionStorage or indexedDB directly.
//   local — sync small settings (localStorage), cached, events, optional debounce
//   kv — async larger data (IndexedDB), batched, coalesced, cross-tab live
//   session — per-tab flags
//   bus — change / saved / error events of both
export { bus } from './events'
export type { Area, DataChange, DataSaved, DataError } from './events'
export { local, session } from './local'
export { kv } from './kv'
export { useLocal, useKv } from './react'

/** Writes everything still pending (call before a hard navigation). */
export async function flushAll(): Promise<void> {
  const { local } = await import('./local')
  const { kv } = await import('./kv')
  local.flush()
  await kv.flush()
}

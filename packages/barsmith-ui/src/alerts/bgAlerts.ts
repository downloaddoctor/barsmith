import { useStore } from '../state/store'
import { market } from '@barsmith/data-adapters'
import { requestNotifyPermission } from './notify'

// Mirrors the price alerts into IndexedDB ('barsmith-bg') so the service worker can check them while the
// page is hidden or closed (periodic background sync, installed PWA on Chromium), and applies the alerts it fired.
const DB = 'barsmith-bg'
const STORE = 'kv'
const SYNC_TAG = 'barsmith-alerts'

// A closed market sends no new prices: the minute check is skipped while every alert symbol is closed (or none is set).
// market.info is cached (5 min while closed), so this costs less than the check it saves.
async function anyOpen(): Promise<boolean> {
  const ids = [...new Set(useStore.getState().priceAlerts.map((a) => a.symbol))]
  const infos = await Promise.all(ids.map((id) => market.info(id).catch(() => null)))
  return infos.some((i) => i?.open !== false)
}

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}

async function put(key: string, value: unknown): Promise<void> {
  const db = await open()
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, key)
    tx.oncomplete = () => res()
    tx.onerror = () => rej(tx.error)
  })
  db.close()
}

async function take<T>(key: string): Promise<T | undefined> {
  const db = await open()
  const v = await new Promise<T | undefined>((res) => {
    const tx = db.transaction(STORE, 'readwrite')
    const os = tx.objectStore(STORE)
    const q = os.get(key)
    q.onsuccess = () => {
      os.delete(key)
      res(q.result as T | undefined)
    }
    q.onerror = () => res(undefined)
  })
  db.close()
  return v
}

// Alerts the service worker fired while the page was away: once-only ones are removed here too.
async function applyFired(): Promise<void> {
  try {
    const ids = (await take<string[]>('fired')) ?? []
    const st = useStore.getState()
    for (const id of ids) st.removePriceAlert(id)
  } catch {
    // IndexedDB unavailable
  }
}

async function registerSync(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const ps = (
      reg as unknown as { periodicSync?: { register: (t: string, o: object) => Promise<void> } }
    )?.periodicSync
    if (ps) await ps.register(SYNC_TAG, { minInterval: 60000 })
  } catch {
    // not installed / permission denied: alerts still fire while the page is open
  }
}

export function initBackgroundAlerts(): void {
  void applyFired().then(() => {
    const push = () => void put('alerts', useStore.getState().priceAlerts).catch(() => {})
    push()
    let last = useStore.getState().priceAlerts
    useStore.subscribe((s) => {
      if (s.priceAlerts === last) return
      last = s.priceAlerts
      push()
      if (last.length > 0) void registerSync()
    })
    if (last.length > 0) void registerSync()
  })

  // The first click anywhere asks for notification permission (browsers need a user gesture).
  const ask = () => {
    window.removeEventListener('pointerdown', ask)
    void requestNotifyPermission()
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    window.addEventListener('pointerdown', ask)
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      if ((e.data as { type?: string })?.type === 'barsmith-fired') void applyFired()
    })
    // A hidden tab keeps the service worker checking once a minute
    window.setInterval(() => {
      if (document.visibilityState === 'visible') return
      void navigator.serviceWorker
        .getRegistration()
        .then(async (r) => (await anyOpen()) && r?.active?.postMessage({ type: 'check' }))
    }, 60000)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void applyFired()
  })
}

const VERSION = '__BUILD_VERSION__'
// Dev (vite --mode isolate): build placeholders are not injected, so only add the isolation headers and
// pass everything through to the network. No precache or cache-first, or stale modules would break HMR.
const DEV = VERSION.startsWith('__')
// Google Fonts (Inter) stay on the CDN but are cached at runtime, so after the first online visit the font
// also works offline and nothing font-related is hosted with the app. Survives version bumps.
const FONT_CACHE = 'barsmith-fonts'
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com']
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
  // __ASSET_PLACEHOLDER__
]

// Cross-origin isolation shim (coi-serviceworker): GitHub Pages cannot send COOP/COEP, so every response
// served through this worker gets them added. 'credentialless' keeps cross-origin subresources and embedded
// frames working without CORP opt-in (Chrome/Edge 96+, Firefox 119+); other browsers stay non-isolated and
// barColumns.ts falls back to plain buffers. Applied at serve time, so cached copies stay untouched.
// Background price alerts: the page mirrors its alerts into IndexedDB 'barsmith-bg'; this worker checks them
// against Binance 1m klines on periodic sync (page closed) or on a 'check' message (page hidden) and shows
// a system notification. Skipped while a window is visible (the page handles alerts itself).
const bgOpen = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open('barsmith-bg', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
const bgGet = async (key) => {
  const db = await bgOpen()
  const v = await new Promise((res) => {
    const q = db.transaction('kv').objectStore('kv').get(key)
    q.onsuccess = () => res(q.result)
    q.onerror = () => res(undefined)
  })
  db.close()
  return v
}
const bgPut = async (key, value) => {
  const db = await bgOpen()
  await new Promise((res) => {
    const tx = db.transaction('kv', 'readwrite')
    tx.objectStore('kv').put(value, key)
    tx.oncomplete = () => res()
    tx.onerror = () => res()
  })
  db.close()
}
const COND_LABELS = {
  cross: 'Crossing',
  up: 'Crossing Up',
  down: 'Crossing Down',
  gt: 'Greater Than',
  lt: 'Less Than'
}
let checking = null
const checkAlerts = () => {
  if (!checking) checking = runCheck().finally(() => (checking = null))
  return checking
}
async function runCheck() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (wins.some((c) => c.visibilityState === 'visible')) return
  const alerts = (await bgGet('alerts')) || []
  if (alerts.length === 0) return
  const state = (await bgGet('state')) || {}
  const fired = (await bgGet('fired')) || []
  const now = Date.now()
  const symbols = [
    ...new Set(alerts.map((a) => a.symbol).filter((s) => /^binance:[A-Z0-9]+USDT$/.test(s || '')))
  ]
  let changed = false
  for (const sym of symbols) {
    const before = state[sym]
    const since = before ? before.time : now - 120000
    let rows
    try {
      const r = await fetch(
        'https://data-api.binance.vision/api/v3/klines?symbol=' +
          encodeURIComponent(sym.replace('binance:', '')) +
          '&interval=1m&limit=1000&startTime=' +
          since
      )
      if (!r.ok) continue
      rows = await r.json()
    } catch {
      continue
    }
    if (!Array.isArray(rows) || rows.length === 0) continue
    const close = Number(rows[rows.length - 1][4])
    state[sym] = { time: Number(rows[rows.length - 1][0]), close }
    if (!before) continue
    let high = Math.max(before.close, close)
    let low = Math.min(before.close, close)
    for (const k of rows) {
      high = Math.max(high, Number(k[2]))
      low = Math.min(low, Number(k[3]))
    }
    for (let i = alerts.length - 1; i >= 0; i--) {
      const a = alerts[i]
      if (a.symbol !== sym) continue
      if (a.expires && now > a.expires) {
        alerts.splice(i, 1)
        changed = true
        continue
      }
      const cond = a.cond || 'cross'
      let hit = false
      if (cond === 'gt') hit = close > a.price
      else if (cond === 'lt') hit = close < a.price
      else if (a.price !== before.close && a.price >= low && a.price <= high) {
        hit = cond === 'cross' || (cond === 'up' ? a.price > before.close : a.price < before.close)
      }
      if (!hit) continue
      const every = a.trigger === 'every'
      if (every && now - (a.lastFired || 0) < 60000) continue
      const text =
        a.message && a.message.trim()
          ? a.message
          : sym.replace('binance:', '') +
            ' ' +
            COND_LABELS[cond] +
            ' ' +
            Number(a.price.toPrecision(8))
      await self.registration.showNotification(sym.replace('binance:', ''), {
        body: text,
        tag: 'barsmith-' + a.id,
        renotify: true,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png'
      })
      changed = true
      if (every) {
        a.lastFired = now
      } else {
        fired.push(a.id)
        alerts.splice(i, 1)
      }
    }
  }
  await bgPut('state', state)
  if (changed) {
    await bgPut('alerts', alerts)
    await bgPut('fired', fired)
    for (const c of wins) c.postMessage({ type: 'barsmith-fired' })
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'barsmith-alerts') event.waitUntil(checkAlerts())
})
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'check') event.waitUntil(checkAlerts())
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus()
      return self.clients.openWindow('./')
    })
  )
})

const isolate = (response) => {
  if (
    !response ||
    response.status === 0 ||
    response.type === 'opaque' ||
    response.type === 'opaqueredirect'
  ) {
    return response
  }
  const headers = new Headers(response.headers)
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  })
}

self.addEventListener('install', (event) => {
  if (DEV) {
    event.waitUntil(self.skipWaiting())
    return
  }
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== VERSION && key !== FONT_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Font CDN: cache-first with background refresh (stale-while-revalidate).
  if (!DEV && FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const refresh = fetch(request)
            .then((response) => {
              if (response.ok) cache.put(request, response.clone())
              return response
            })
            .catch(() => cached)
          return cached || refresh
        })
      )
    )
    return
  }
  // Provider APIs (Binance) are cross-origin: never cache or proxy them, or klines/quotes would go stale.
  if (url.origin !== self.location.origin) return
  if (DEV) {
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return
    event.respondWith(fetch(request).then(isolate))
    return
  }
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return

  // Page loads go network-first so a new build is never hidden behind a stale cached index.html
  // (which would keep loading the previous hashed bundles and workers).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(VERSION).then((cache) => cache.put('./index.html', copy))
          return isolate(response)
        })
        .catch(() => caches.match('./index.html').then(isolate))
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return isolate(cached)

      return fetch(request)
        .then((response) => {
          if (response.ok && response.status !== 206) {
            const copy = response.clone()
            caches.open(VERSION).then((cache) => cache.put(request, copy))
          }
          return isolate(response)
        })
        .catch(() => caches.match('./index.html').then(isolate))
    })
  )
})

import { getSocket, setRest, setSocket } from './syncTransport'

// Connection to the hub: WebSocket first, server-sent events plus POST as the fallback, with backoff and
// parking while another tab of this browser holds the connection.

export interface ConnectHooks {
  // the '?id=...' part of the connect address
  query: () => string
  // a connection is up (first load, or again after the server restarted)
  opened: () => void
  event: (ev: string, data: unknown) => void
  status: (patch: { online?: boolean; elsewhere?: boolean; hub?: boolean }) => void
  // true while parked because another tab holds the connection
  parked: () => boolean
}

export function connectHub(hooks: ConnectHooks): void {
  let delay = 1000
  const opened = () => {
    delay = 1000
    hooks.opened()
  }
  const retry = () => {
    window.setTimeout(connect, delay)
    delay = Math.min(delay * 2, 30000)
  }
  // replaced by another tab: stay idle (retrying would kick that tab out again) until this one is focused
  const park = () => hooks.status({ online: false, elsewhere: true })
  const resume = () => {
    if (document.visibilityState !== 'visible' || !hooks.parked()) return
    hooks.status({ elsewhere: false })
    connect()
  }
  window.addEventListener('focus', resume)
  document.addEventListener('visibilitychange', resume)

  // REST fallback (server-sent events down, POST up) for networks that block WebSockets
  const fallback = () => {
    if (typeof EventSource === 'undefined') return void retry()
    const es = new EventSource('/sync/events' + hooks.query())
    es.onopen = () => {
      setRest(true)
      opened()
    }
    es.addEventListener('replaced', () => {
      setRest(false)
      es.close()
      park()
    })
    es.onerror = () => {
      setRest(false)
      hooks.status({ online: false })
      // no hub on this server (static host): stop retrying
      if (es.readyState === EventSource.CLOSED) return hooks.status({ hub: false })
      // lost connection: start over, WebSocket first
      es.close()
      retry()
    }
    for (const ev of ['peers', 'msg'])
      es.addEventListener(ev, (e) => {
        try {
          hooks.event(ev, JSON.parse((e as MessageEvent<string>).data))
        } catch {
          // malformed message: ignored
        }
      })
  }

  const connect = () => {
    const scheme = window.location.protocol === 'https:' ? 'wss://' : 'ws://'
    let ws: WebSocket
    try {
      ws = new WebSocket(scheme + window.location.host + '/sync/ws' + hooks.query())
    } catch {
      // blocked (an https page may not open ws:// to a network address)
      hooks.status({ online: false })
      return retry()
    }
    let up = false
    const limit = window.setTimeout(() => ws.close(), 4000)
    ws.onopen = () => {
      up = true
      window.clearTimeout(limit)
      setSocket(ws)
      opened()
    }
    ws.onmessage = (e: MessageEvent<string>) => {
      try {
        const m = JSON.parse(e.data) as { ev: string; data: unknown }
        hooks.event(m.ev, m.data)
      } catch {
        // malformed message: ignored
      }
    }
    ws.onclose = (e) => {
      window.clearTimeout(limit)
      if (getSocket() === ws) setSocket(null)
      if (e.code === 4001) return park()
      if (!up) return fallback()
      hooks.status({ online: false })
      retry()
    }
  }
  connect()
}

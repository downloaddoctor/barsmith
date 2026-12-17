'use strict'
// Barsmith offline server. One file, no dependencies, Node 20+.
// First run: downloads the website into the 'web' folder next to this file. After that it serves 'web' with no
// internet needed and also acts as the provider proxy on the same local port, so the app never updates by itself.
// Usage: node barsmith-proxy.cjs [port] [--update]   (--update downloads the site again)
const http = require('node:http')
const https = require('node:https')
const net = require('node:net')
const tls = require('node:tls')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')

// the device sync hub (scripts/sync-hub.cjs, generated from syncHub.ts); optional when that file is missing
let hub = null
try {
  hub = require('./sync-hub.cjs')
} catch {
  hub = null
}
const hubMw = []
// --lan (or BARSMITH_LAN=1) opens the port to the local network so other devices can reach the sync hub
let LAN = process.argv.includes('--lan') || process.env.BARSMITH_LAN === '1'

const SITE = process.env.BARSMITH_SITE || '__SITE__'
const ROOT = path.join(__dirname, 'web')
const PORT = Number(process.argv.find((a) => /^\d+$/.test(a)) || 24730)
const UPDATE = process.argv.includes('--update')
// set when BARSMITH_SITE is a Vite dev server: no site is downloaded, only the proxy runs for that page
let PROXY_ONLY = false
// no port given: 24730, and 24731 when that one is taken
const EXPLICIT = process.argv.some((a) => /^\d+$/.test(a))

function openBrowser(port) {
  const url = 'http://localhost:' + port
  const cmd =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]]
  try {
    require('node:child_process')
      .spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true })
      .on('error', () => {})
      .unref()
  } catch {
    // no browser launcher available: the address is printed anyway
  }
}
const ROUTE = /^\/proxy\/([^/?]+)(\/[^?]*)?(\?.*)?$/
const CTRL = /(^|[?&])__px=([^&]*)&?/
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const PRIVATE =
  /^(localhost|.*\.local|.*\.internal|\[.*\]|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01]))/
const HOP = new Set([
  'host',
  'connection',
  'upgrade',
  'keep-alive',
  'transfer-encoding',
  'sec-websocket-key',
  'sec-websocket-version',
  'sec-websocket-extensions'
])
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm'
}
const TEXT = /\.(html|js|css|json|webmanifest)$/
const REF =
  /["'`(]((?:\.{1,2}\/)*[\w@.\-/]+\.(?:js|css|svg|png|json|webmanifest|woff2?|ico|wasm))["'`)]/g

// ---- download the website into ./web ----
async function download() {
  if (!/^https?:\/\//.test(SITE))
    throw new Error('Site address unknown: set BARSMITH_SITE=https://your-site/path/')
  const base = new URL(SITE.endsWith('/') ? SITE : SITE + '/')
  const tmp = ROOT + '.tmp'
  fs.rmSync(tmp, { recursive: true, force: true })
  const seen = new Set()
  const queue = [
    'index.html',
    'sw.js',
    'manifest.webmanifest',
    'icon.svg',
    'icon-192.png',
    'icon-512.png',
    'icon-maskable-512.png'
  ]
  let count = 0
  console.log('Downloading ' + base.href + ' ...')
  while (queue.length && seen.size < 2000) {
    const rel = queue.shift()
    if (seen.has(rel)) continue
    seen.add(rel)
    const url = new URL(rel, base)
    let res
    try {
      res = await fetch(url)
    } catch (e) {
      if (rel === 'index.html') throw e
      continue
    }
    const type = res.headers.get('content-type') || ''
    // a missing file on an SPA host answers with index.html: not the file
    if (!res.ok || (type.includes('text/html') && rel !== 'index.html')) {
      if (rel === 'index.html') throw new Error('index.html: HTTP ' + res.status)
      continue
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (rel === 'index.html' && buf.includes('/@vite/client')) {
      // a dev server has no build to copy: run as the proxy only for that page (allowed through SITE_ORIGIN)
      console.log('This address is a dev server, not a build. So only Proxy is enabled. NO serving')
      PROXY_ONLY = true
      return
    }
    const file = path.join(tmp, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, buf)
    count++
    if (!TEXT.test(rel)) continue
    for (const m of buf.toString('utf8').matchAll(REF)) {
      let u
      try {
        u = new URL(m[1], url)
      } catch {
        continue
      }
      if (u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) continue
      queue.push(decodeURIComponent(u.pathname.slice(base.pathname.length)))
    }
  }
  fs.rmSync(ROOT, { recursive: true, force: true })
  fs.renameSync(tmp, ROOT)
  console.log('Downloaded ' + count + ' files to ' + ROOT)
}

// ---- proxy ----
function parse(url) {
  const m = ROUTE.exec(url || '')
  if (!m) return null
  let query = m[3] || ''
  let ctl = {}
  const c = CTRL.exec(query)
  if (c) {
    try {
      ctl = JSON.parse(Buffer.from(c[2], 'base64url').toString('utf8'))
    } catch {
      ctl = {}
    }
    query = query.replace(CTRL, (_a, lead) => lead).replace(/[?&]$/, '')
  }
  return { host: m[1].toLowerCase(), path: (m[2] || '/') + query, ctl }
}

// same-origin pages on a loopback Host only (blocks other sites and DNS rebinding); private targets refused
function allowed(req, t) {
  if (!LOCAL.test(req.headers.host || '')) return false
  return originOk(req) && !PRIVATE.test(t.host)
}

// the page may be this server's own copy or the live website this file was downloaded from (BARSMITH_SITE)
const SITE_ORIGIN = (() => {
  try {
    return new URL(SITE).origin
  } catch {
    return ''
  }
})()

function originOk(req) {
  const o = req.headers.origin
  if (!o) return true
  try {
    const u = new URL(o)
    return u.host === req.headers.host || (SITE_ORIGIN !== '' && u.origin === SITE_ORIGIN)
  } catch {
    return false
  }
}

// CORS + Private Network Access answer, only for an allowed page origin, never a wildcard
function cors(req, res) {
  const o = req.headers.origin
  if (!o || !originOk(req)) return
  res.setHeader('access-control-allow-origin', o)
  res.setHeader('vary', 'Origin')
  res.setHeader('access-control-allow-private-network', 'true')
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.setHeader(
    'access-control-allow-headers',
    req.headers['access-control-request-headers'] || '*'
  )
  res.setHeader('access-control-max-age', '600')
}

function build(req, t) {
  const out = {}
  const rm = new Set((t.ctl.remove || []).map((h) => h.toLowerCase()))
  for (const [k, v] of Object.entries(req.headers))
    if (v != null && !HOP.has(k) && !rm.has(k)) out[k] = v
  for (const [k, v] of Object.entries(t.ctl.set || {})) out[k.toLowerCase()] = v
  out.host = t.host
  return out
}

function forward(req, res, t) {
  const lib = t.ctl.scheme === 'http' ? http : https
  const up = lib.request(
    {
      host: t.host.replace(/:\d+$/, ''),
      port: (/:(\d+)$/.exec(t.host) || [])[1],
      path: t.path,
      method: req.method,
      headers: build(req, t)
    },
    (r) => {
      // the provider's own CORS headers must not override ours
      const h = { ...r.headers }
      for (const k of Object.keys(h)) if (k.startsWith('access-control-')) delete h[k]
      res.writeHead(r.statusCode || 502, h)
      r.pipe(res)
    }
  )
  up.on('error', () => {
    if (!res.headersSent) res.writeHead(502)
    res.end()
  })
  req.pipe(up)
}

function upgrade(req, socket, head, t) {
  const secure = t.ctl.scheme !== 'http'
  const name = t.host.replace(/:\d+$/, '')
  const port = Number((/:(\d+)$/.exec(t.host) || [])[1] || (secure ? 443 : 80))
  const up = secure
    ? tls.connect({ host: name, port, servername: name })
    : net.connect({ host: name, port })
  const kill = () => {
    up.destroy()
    socket.destroy()
  }
  up.on('error', kill)
  socket.on('error', kill)
  up.on(secure ? 'secureConnect' : 'connect', () => {
    const h = build(req, t)
    if (!h.origin) h.origin = (secure ? 'https://' : 'http://') + t.host
    const lines = ['GET ' + t.path + ' HTTP/1.1']
    for (const [k, v] of Object.entries(h))
      lines.push(k + ': ' + (Array.isArray(v) ? v.join(', ') : v))
    lines.push(
      'Upgrade: websocket',
      'Connection: Upgrade',
      'Sec-WebSocket-Key: ' + req.headers['sec-websocket-key'],
      'Sec-WebSocket-Version: ' + (req.headers['sec-websocket-version'] || '13')
    )
    up.write(lines.join('\r\n') + '\r\n\r\n')
    if (head.length) up.write(head)
    up.pipe(socket)
    socket.pipe(up)
  })
}

// ---- static files from ./web ----
function serve(req, res) {
  let rel
  try {
    rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  } catch {
    res.writeHead(400)
    return res.end()
  }
  let file = path.join(ROOT, rel)
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    res.writeHead(403)
    return res.end()
  }
  fs.stat(file, (e, s) => {
    if (!e && s.isDirectory()) file = path.join(file, 'index.html')
    else if (e) file = path.join(ROOT, 'index.html')
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'
    const rs = fs.createReadStream(file)
    rs.on('error', () => {
      res.writeHead(404)
      res.end('not found')
    })
    rs.on('open', () => {
      res.writeHead(200, {
        'content-type': type,
        'service-worker-allowed': '/',
        'cross-origin-opener-policy': 'same-origin',
        'cross-origin-embedder-policy': 'credentialless',
        'cache-control': 'no-cache'
      })
      rs.pipe(res)
    })
  })
}

async function main() {
  if (UPDATE || !fs.existsSync(path.join(ROOT, 'index.html'))) await download()
  const server = http.createServer((req, res) => {
    const route = (req.url || '').split('?')[0]
    if (route.startsWith('/sync/') && hubMw.length)
      return hubMw[0](req, res, () => {
        res.writeHead(404)
        res.end()
      })
    // other devices (LAN mode) may only use the sync hub, never the proxy or the files
    if (!LOCAL.test(req.headers.host || '')) {
      res.writeHead(403)
      return res.end('forbidden')
    }
    cors(req, res)
    if (req.method === 'OPTIONS' && originOk(req)) {
      res.writeHead(204)
      return res.end()
    }
    // REST liveness probe (api.ts checkProxy, polled while not connected)
    if ((req.url || '').split('?')[0] === '/proxy/__ping') {
      res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' })
      return res.end('barsmith-proxy')
    }
    const t = parse(req.url)
    if (!t) return serve(req, res)
    if (!allowed(req, t)) {
      res.writeHead(403)
      return res.end('forbidden')
    }
    forward(req, res, t)
  })
  if (hub)
    hub.attach({
      middlewares: { use: (f) => hubMw.push(f) },
      httpServer: server,
      // the live website this file came from counts as the server's own page for the hub
      site: SITE_ORIGIN,
      // asked from the sync dialog: listen on the local network too, same port, no restart
      lan: (done) => {
        if (LAN) return done()
        const addr = server.address()
        const port = addr && typeof addr === 'object' ? addr.port : 0
        if (!port) return
        LAN = true
        server.close()
        server.once('error', () => {
          LAN = false
          server.listen(port, '127.0.0.1')
        })
        server.listen(port, '0.0.0.0', () => {
          server.removeAllListeners('error')
          console.log('Sync hub open to the local network on port ' + port)
          done()
        })
      }
    })
  server.on('upgrade', (req, socket, head) => {
    // the sync hub answers its own upgrades (its listener is registered above)
    if ((req.url || '').startsWith('/sync/')) return
    // link socket: open = proxy alive; the app watches it (api.ts openLink)
    if ((req.url || '').split('?')[0] === '/proxy/__link') {
      const key = req.headers['sec-websocket-key']
      if (!LOCAL.test(req.headers.host || '') || !originOk(req) || typeof key !== 'string')
        return socket.destroy()
      const accept = crypto
        .createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64')
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
          accept +
          '\r\n\r\n'
      )
      socket.on('error', () => socket.destroy())
      socket.on('data', (d) => {
        if (d.length > 0 && (d[0] & 0x0f) === 8) socket.end()
      })
      return
    }
    const t = parse(req.url)
    if (!t || !allowed(req, t)) return socket.destroy()
    upgrade(req, socket, head, t)
  })
  const start = (port, retry) => {
    server.once('error', (e) => {
      if (e.code === 'EADDRINUSE' && retry) return start(port + 1, false)
      console.error(e.code === 'EADDRINUSE' ? 'Port ' + port + ' is taken.' : e.message)
      process.exit(1)
    })
    server.listen(port, LAN ? '0.0.0.0' : '127.0.0.1', () => {
      server.removeAllListeners('error')
      console.log(
        PROXY_ONLY
          ? 'Barsmith proxy only on http://localhost:' + port + ' for the dev page ' + SITE
          : 'Barsmith at http://localhost:' + port + ' (offline, serving ' + ROOT + ')'
      )
      if (LAN) console.log('Sync hub open to the local network on port ' + port)
      if (!PROXY_ONLY) openBrowser(port)
    })
  }
  start(PORT, !EXPLICIT)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})

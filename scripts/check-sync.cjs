'use strict'
// Device hub check: only this server's own page may open the server to the network or link other servers.
const assert = require('node:assert')
const http = require('node:http')
const { randomBytes } = require('node:crypto')
const { attach } = require('./sync-hub.cjs')

let lanCalls = 0
let middleware
const server = http.createServer((req, res) => middleware(req, res, () => res.end()))
attach({
  middlewares: { use: (fn) => (middleware = fn) },
  httpServer: server,
  site: 'https://site.example',
  lan: () => lanCalls++
})

// a masked client text frame (short payloads only)
function frame(text) {
  const data = Buffer.from(text)
  const mask = randomBytes(4)
  const body = Buffer.from(data.map((b, i) => b ^ mask[i & 3]))
  return Buffer.concat([Buffer.from([0x81, 0x80 | data.length]), mask, body])
}

function open(id, origin) {
  return new Promise((resolve, reject) => {
    const headers = {
      connection: 'Upgrade',
      upgrade: 'websocket',
      'sec-websocket-key': randomBytes(16).toString('base64'),
      'sec-websocket-version': '13'
    }
    if (origin) headers.origin = origin
    const req = http.request({
      host: '127.0.0.1',
      port: server.address().port,
      path: '/sync/ws?id=' + id,
      headers
    })
    req.on('upgrade', (res, socket, head) => {
      // collect the server's 'hub' events (unmasked text frames, short or 16-bit length)
      socket.hubs = []
      let buf = Buffer.alloc(0)
      socket.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk])
        for (;;) {
          if (buf.length < 2) return
          const short = buf[1] & 0x7f
          const at = short === 126 ? 4 : 2
          if (buf.length < at) return
          const len = short === 126 ? buf.readUInt16BE(2) : short
          if (buf.length < at + len) return
          if ((buf[0] & 0x0f) === 1) {
            const m = JSON.parse(buf.subarray(at, at + len).toString('utf8'))
            if (m.ev === 'hub') socket.hubs.push(m.data)
          }
          buf = buf.subarray(at + len)
        }
      })
      // the first frame (the hub status) often arrives together with the 101 response
      if (head.length > 0) socket.emit('data', head)
      resolve(socket)
    })
    req.on('error', reject)
    req.end()
  })
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 200))

async function sendLan(id, origin) {
  const socket = await open(id, origin)
  socket.write(frame(JSON.stringify({ type: 'lan' })))
  await wait()
  socket.destroy()
}

// links (on) or unlinks the server with code 000001 (192.168.0.1); returns the codes the hub reports as linked
async function sendConnect(id, origin, on) {
  const socket = await open(id, origin)
  await wait()
  socket.write(frame(JSON.stringify({ type: 'connect', data: { code: '000001', on } })))
  await wait()
  socket.destroy()
  return socket.hubs.at(-1).linked
}

// the REST fallback: an event stream registers the device, a POST carries the message
function sendLanRest(id) {
  const base = 'http://127.0.0.1:' + server.address().port
  return new Promise((resolve, reject) => {
    const events = http.get(base + '/sync/events?id=' + id, (stream) => {
      stream.once('data', async () => {
        const res = await fetch(base + '/sync/send', {
          method: 'POST',
          body: JSON.stringify({ from: id, type: 'lan' })
        })
        events.destroy()
        resolve(res.status)
      })
    })
    events.on('error', reject)
  })
}

server.listen(0, '127.0.0.1', async () => {
  try {
    await sendLan('foreign-page', 'http://example.com')
    assert.strictEqual(lanCalls, 0, 'a page of another origin must not open the server')
    await sendLan('own-page-1', 'http://127.0.0.1:' + server.address().port)
    assert.strictEqual(lanCalls, 1, 'the own page opens the server')
    await sendLan('site-page', 'https://site.example')
    assert.strictEqual(lanCalls, 2, 'the live website page opens the server')
    await sendLan('no-origin', '')
    lanCalls--
    assert.strictEqual(lanCalls, 2, 'a non-browser client opens the server')
    assert.deepStrictEqual(
      await sendConnect('foreign-link', 'http://example.com', true),
      [],
      'a page of another origin must not link servers'
    )
    assert.deepStrictEqual(
      await sendConnect('own-link-1', 'http://127.0.0.1:' + server.address().port, true),
      ['000001'],
      'the own page links a server'
    )
    assert.deepStrictEqual(
      await sendConnect('foreign-unlink', 'http://example.com', false),
      ['000001'],
      'a page of another origin must not unlink servers'
    )
    assert.deepStrictEqual(
      await sendConnect('own-link-2', '', false),
      [],
      'a non-browser client unlinks the server'
    )
    assert.strictEqual(await sendLanRest('rest-page'), 204, 'the REST fallback delivers')
    assert.strictEqual(lanCalls, 3, 'the REST fallback opens the server')
    console.log('SYNC OK')
    process.exit(0)
  } catch (e) {
    console.error(e)
    process.exit(1)
  }
})

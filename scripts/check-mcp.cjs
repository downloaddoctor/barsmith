// Smoke test for the MCP relay: spawns scripts/mcp-server.cjs, then plays the app with a fake SSE client.
// Run: node scripts/check-mcp.cjs   (no build needed; the server holds no logic)
const { spawn } = require('child_process')
const http = require('http')
const path = require('path')
const schemas = require('./mcp-schemas.cjs')

const p = spawn(process.execPath, [path.join(__dirname, 'mcp-server.cjs')], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { ...process.env, BARSMITH_PORT: '7399', BARSMITH_TOKEN: 'test' }
})
const waiting = new Map()
let buf = ''
p.stdout.setEncoding('utf8')
p.stdout.on('data', (c) => {
  buf += c
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const m = JSON.parse(buf.slice(0, i))
    buf = buf.slice(i + 1)
    const w = waiting.get(m.id)
    if (w) {
      waiting.delete(m.id)
      w(m)
    }
  }
})
let n = 0
const rpc = (method, params) =>
  new Promise((res) => {
    const id = ++n
    waiting.set(id, res)
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result
let fail = 0
const ok = (name, cond, extra) => {
  if (!cond) {
    fail++
    console.log('FAIL ' + name + (extra ? ': ' + extra : ''))
  }
}

;(async () => {
  const init = await rpc('initialize', { protocolVersion: '2024-11-05' })
  ok('initialize', init.result.serverInfo.name === 'barsmith')
  const list = await rpc('tools/list', {})
  ok('tool list matches schemas', list.result.tools.length === schemas.length)
  for (const t of [
    'datasets',
    'get_bars',
    'summarize',
    'run_backtest',
    'sweep',
    'final_holdout',
    'render_chart'
  ])
    ok(
      'tool ' + t,
      list.result.tools.some((x) => x.name === t)
    )

  const none = await call('datasets', {})
  ok(
    'no app connected is an error',
    none.isError && /open the Barsmith app/.test(none.content[0].text)
  )
  const unknown = await rpc('tools/call', { name: 'nope', arguments: {} })
  ok('unknown tool', !!unknown.error)

  // fake app: answers every relayed call with an echo; render_chart answers with an image
  const seen = []
  const connected = new Promise((resolve) => {
    http.get('http://127.0.0.1:7399/events?token=test', (res) => {
      res.setEncoding('utf8')
      res.on('error', () => {})
      res.req.on('error', () => {})
      let b = ''
      res.on('data', (c) => {
        b += c
        if (b.includes(': connected')) resolve()
        let i
        while ((i = b.indexOf('\n\n')) >= 0) {
          const ev = b.slice(0, i)
          b = b.slice(i + 2)
          if (!ev.startsWith('data: ')) continue
          const m = JSON.parse(ev.slice(6))
          seen.push(m)
          const result =
            m.type === 'render_chart'
              ? { image: 'AAAA', mimeType: 'image/png', width: 1, height: 1 }
              : { echo: m.type, args: m.args }
          const rq = http.request('http://127.0.0.1:7399/result?token=test', { method: 'POST' })
          rq.on('error', () => {})
          rq.end(JSON.stringify({ id: m.id, ok: true, result }))
        }
      })
    })
  })
  await connected

  const a = await call('get_bars', { limit: 3, fields: 'time,close' })
  ok('relayed', !a.isError && JSON.parse(a.content[0].text).echo === 'get_bars', JSON.stringify(a))
  ok('args forwarded', seen[0] && seen[0].args.limit === 3 && seen[0].args.fields === 'time,close')
  const img = await call('render_chart', {})
  ok('image content', img.content[0].type === 'image' && img.content[0].data === 'AAAA')

  const bh = await fetch('http://127.0.0.1:7399/events?token=wrong')
  ok('rejects bad token', bh.status === 403)
  const bo = await fetch('http://127.0.0.1:7399/events?token=test', {
    headers: { Origin: 'https://evil.example' }
  })
  ok('rejects foreign origin', bo.status === 403)
  console.log(fail ? fail + ' failures' : 'MCP OK')
  p.kill()
  process.exit(fail ? 1 : 0)
})()

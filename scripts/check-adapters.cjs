// Smoke test for barsmith-data-adapters: compile with tsc to .smoke-da, then run.
const { execSync } = require('child_process')
const path = require('path')
const root = path.join(__dirname, '..')
execSync(
  'pnpm --filter @barsmith/ui exec tsc ../barsmith-data-adapters/src/index.ts --outDir ../../.smoke-da --module commonjs --target ES2022 --moduleResolution node --skipLibCheck --esModuleInterop',
  { cwd: root, stdio: 'inherit' }
)
const { parseCsv, parseJson, toCsv, toJson } = require('../.smoke-da/index.js')
let fail = 0
const eq = (name, a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    fail++
    console.log('FAIL ' + name + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b))
  }
}
const c = parseCsv(
  'Date,Open,High,Low,Close,Volume\n2024-01-01 00:00:00,1,2,0.5,1.5,10\n2024-01-01 00:00:00,1,2,0.5,1.6,11\nbad,row\n'
)
eq('csv count', c.bars.length, 1)
eq('csv dup last wins', c.bars[0].close, 1.6)
eq('csv skipped', c.skipped, 1)
const c2 = parseCsv('1700000000000;1;2;0.5;1.5;7\n1699999940000;1;2;0.5;1.4;6')
eq(
  'csv headerless ms sorted',
  c2.bars.map((b) => b.time),
  [1699999940, 1700000000]
)
const j = parseJson('[[1700000000,1,2,0.5,1.5,10],{"t":1700000060,"o":1,"h":2,"l":0.5,"c":1.2}]')
eq('json count', j.bars.length, 2)
eq('json volume absent', j.bars[1].volume, undefined)
eq(
  'roundtrip json',
  parseJson(toJson(j.bars)).bars,
  j.bars.map((b) => ({ ...b, volume: b.volume ?? 0 }))
)
eq('roundtrip csv', parseCsv(toCsv(c.bars)).bars, c.bars)
const { detectGaps } = require('../.smoke-da/index.js')
const g = detectGaps(
  [60, 120, 180, 420, 480].map((t) => ({ time: t, open: 1, high: 1, low: 1, close: 1 }))
)
eq('gap count', g.gaps, 1)
eq('gap missing', g.missingBars, 3)
eq('gap largest', g.largest, { from: 180, to: 420 })
const { closeGaps } = require('../.smoke-da/index.js')
const cg = closeGaps(
  [60, 120, 180, 420, 480, 1080].map((t) => ({ time: t, open: 1, high: 1, low: 1, close: 1 }))
)
eq(
  'closeGaps times',
  cg.map((b) => b.time),
  [60, 120, 180, 240, 300, 360]
)
eq('closeGaps idempotent', closeGaps(cg), cg)
const { createGapCloser } = require('../.smoke-da/index.js')
const closer = createGapCloser()
let series = Array.from({ length: 1500 }, (_, i) => ({
  time: 60 * (i + 1) + (i >= 700 ? 3600 : 0),
  open: 1,
  high: 1,
  low: 1,
  close: 1
}))
const first = closer(series)
eq('gapCloser full', first, closeGaps(series))
const last = series[series.length - 1]
series = [...series.slice(0, -1), { ...last, close: 2 }, { ...last, time: last.time + 7200 }]
const ticked = closer(series)
eq('gapCloser tail', ticked, closeGaps(series))
eq('gapCloser reuses prefix', ticked[1000] === first[1000], true)
series = [{ ...series[0], time: 0 }, ...series]
eq('gapCloser prepend', closer(series), closeGaps(series))

const flatBar = (_, i) => ({ time: 60 * (i + 1), open: 1, high: 1, low: 1, close: 1 })
const flat = Array.from({ length: 1500 }, flatBar)
const flatCloser = createGapCloser()
flatCloser(flat)
const flatNext = [...flat, flatBar(null, 1500)]
eq('gapCloser gapless uncopied', flatCloser(flatNext) === flatNext, true)

const { mergeBars } = require('../.smoke-da/index.js')
const mk = (ts, c) => ts.map((t) => ({ time: t, open: c, high: c, low: c, close: c }))
eq(
  'append',
  mergeBars(mk([1, 2, 3], 1), mk([2, 3, 4, 5], 2), 'append').map((b) => b.time),
  [1, 2, 3, 4, 5]
)
eq('append keeps old', mergeBars(mk([1, 2, 3], 1), mk([3, 4], 2), 'append')[2].close, 1)
eq(
  'merge incoming wins',
  mergeBars(mk([1, 2, 3], 1), mk([3, 4], 2), 'merge').map((b) => b.close),
  [1, 1, 2, 2]
)
eq(
  'replace',
  mergeBars(mk([1], 1), mk([9], 2), 'replace').map((b) => b.time),
  [9]
)
const { applyUpdate } = require('../.smoke-da/index.js')
const base = mk([60], 5)
Object.freeze(base)
const times = (r) => (Array.isArray(r) ? r.map((b) => b.time) : r)
eq('tick same bar', applyUpdate(base, { price: 7, time: 90 }, 60)[0].high, 7)
eq('tick next bar', times(applyUpdate(base, { price: 7, time: 125 }, 60)), [60, 120])
eq('tick gap', applyUpdate(base, { price: 7, time: 300 }, 60), 'resync')
eq('tick stale', applyUpdate(base, { price: 7, time: 30 }, 60), null)
eq('bar append', times(applyUpdate(base, { bar: mk([120], 6)[0], closed: false }, 60)), [60, 120])
eq('bar gap', applyUpdate(base, { bar: mk([240], 6)[0], closed: false }, 60), 'resync')
// the closer trusts applyUpdate's patch link: results must still match a full pass
const liveCloser = createGapCloser()
let live = series.slice()
const before = liveCloser(live)
for (const dt of [1, 60, 61]) {
  live = applyUpdate(live, { price: 3, time: live[live.length - 1].time + dt }, 60)
  eq('gapCloser after tick +' + dt, liveCloser(live), closeGaps(live))
}
eq('gapCloser tick reuses prefix', liveCloser(live)[1000] === before[1000], true)
// Upstox candles against a stubbed fetch: newest-first rows come back sorted, daily stamps move to UTC midnight
const upstoxCheck = async () => {
  const store = {}
  globalThis.localStorage = {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => (store[k] = v)
  }
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(url)
    const candles = [
      ['2025-01-02T00:00:00+05:30', 2, 2, 2, 2, 1, 0],
      ['2025-01-01T00:00:00+05:30', 1, 1, 1, 1, 1, 0]
    ]
    return new Response(JSON.stringify({ data: { candles } }))
  }
  const { getProvider, setCredential } = require('../.smoke-da/index.js')
  setCredential('upstox', 'test')
  const day = (d) => Date.parse(d) / 1000
  const bars = await getProvider('upstox').fetchBars({
    symbol: 'NSE_EQ|INE002A01018',
    from: day('2025-01-01'),
    to: day('2025-01-03'),
    interval: 86400
  })
  eq(
    'upstox times',
    bars.map((b) => b.time),
    [day('2025-01-01'), day('2025-01-02')]
  )
  eq('upstox url', urls, [
    'https://api.upstox.com/v3/historical-candle/NSE_EQ%7CINE002A01018/days/1/2025-01-03/2025-01-01'
  ])
}
const upstoxLabelCheck = async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ data: { 'NSE_EQ:NHPC': { last_price: 1 } } }))
  const { getProvider } = require('../.smoke-da/index.js')
  const i = await getProvider('upstox').info('NSE_EQ|INE848E01016')
  eq('upstox label', i.label, 'NHPC')
}
// A failed older page keeps the newer bars; a young listing with few candles is returned as it is
const partialCheck = async () => {
  const { getProvider, market } = require('../.smoke-da/index.js')
  const binance = getProvider('binance')
  const day = 86400
  const rows = (from, n) =>
    Array.from({ length: n }, (_, i) => [(from + i) * day * 1000, 1, 2, 0.5, 1.5, 1])
  let calls = 0
  globalThis.fetch = async () => {
    if (calls++ > 0) throw new Error('down')
    return new Response(JSON.stringify(rows(5000, 1000)))
  }
  const range = { symbol: 'BTCUSDT', from: 0, to: 6000 * day, interval: day }
  eq('partial keeps bars', (await binance.fetchBars({ ...range, partial: true })).length, 1000)
  // strict pages oldest first, so its first page has to leave room for a second request
  calls = 0
  globalThis.fetch = async () => {
    if (calls++ > 0) throw new Error('down')
    return new Response(JSON.stringify(rows(0, 1000)))
  }
  let threw = false
  await binance.fetchBars(range).catch(() => (threw = true))
  eq('strict fetch throws', threw, true)
  const listed = Math.floor(Date.now() / 1000 / day) - 50
  globalThis.fetch = async () => new Response(JSON.stringify(rows(listed, 50)))
  eq('young listing', (await market.latest('binance:NEWUSDT', day, 3000)).length, 50)
  let end
  globalThis.fetch = async () => new Response('[]')
  await binance.fetchBars({ ...range, partial: true, onEnd: (e) => (end = e) })
  eq('empty page is history start', end, 'start')
  // a closure longer than the first widenings must not end the search: 10 new bars, 100 more a day earlier
  const now = Math.floor(Date.now() / 1000)
  const minutes = (end, n) =>
    Array.from({ length: n }, (_, i) => [(end - (n - i) * 60) * 1000, 1, 2, 0.5, 1.5, 1])
  globalThis.fetch = async () =>
    new Response(JSON.stringify([...minutes(now - day, 100), ...minutes(now, 10)]))
  eq('closure widened', (await market.latest('binance:GAPUSDT', 60, 100)).length, 100)
}
// Reliability: idempotent calls retry, writes are sent once, a failing provider trips its own breaker only
const reliabilityCheck = async () => {
  const { guarded, resetBreaker, ProviderUnavailableError } = require('../.smoke-da/index.js')
  resetBreaker()
  let t = 0
  const deps = { now: () => t, sleep: async () => {}, random: () => 0.5 }
  const reply = (status) => new Response('x', { status })
  let calls = 0
  const flaky = async () => (++calls < 3 ? reply(503) : reply(200))
  eq('retry GET until ok', (await guarded('r1', 'GET', flaky, null, deps)).status, 200)
  eq('retry GET attempts', calls, 3)
  calls = 0
  const down = async () => (calls++, reply(503))
  eq('write sent once', (await guarded('r2', 'POST', down, null, deps)).status, 503)
  eq('write attempts', calls, 1)
  calls = 0
  const bad = async () => (calls++, reply(404))
  eq('4xx not retried', (await guarded('r3', 'GET', bad, null, deps)).status, 404)
  eq('4xx attempts', calls, 1)
  const dead = async () => {
    throw new TypeError('network')
  }
  for (let i = 0; i < 5; i++) await guarded('r4', 'GET', dead, null, deps).catch(() => undefined)
  let refused = false
  await guarded('r4', 'GET', flaky, null, deps).catch(
    (e) => (refused = e instanceof ProviderUnavailableError)
  )
  eq('breaker opens', refused, true)
  eq(
    'other provider unaffected',
    (await guarded('r5', 'GET', async () => reply(200), null, deps)).status,
    200
  )
  t += 20000
  calls = 5
  eq(
    'breaker half-open probe',
    (await guarded('r4', 'GET', async () => reply(200), null, deps)).status,
    200
  )
  const ctl = new AbortController()
  ctl.abort()
  calls = 0
  await guarded(
    'r6',
    'GET',
    async () => (calls++, Promise.reject(new Error('aborted'))),
    ctl.signal,
    deps
  ).catch(() => undefined)
  eq('caller abort not retried', calls, 1)
  resetBreaker()
}
upstoxCheck()
  .then(upstoxLabelCheck)
  .then(partialCheck)
  .then(reliabilityCheck)
  .catch((e) => {
    fail++
    console.log('FAIL upstox: ' + e.message)
  })
  .then(() => {
    console.log(fail ? fail + ' failures' : 'ADAPTERS OK')
    process.exitCode = fail ? 1 : 0
  })

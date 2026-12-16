// Dataset store test: incremental append/prepend must equal a full save, and survive being cut off mid-write.
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..')
const ts = require(
  require.resolve('typescript', { paths: [path.join(root, 'packages/barsmith-ui')] })
)

const files = new Map()
const kv = new Map()
let budget = Infinity
const spend = () => {
  if (budget <= 0) throw new Error('killed')
  budget--
}

const dir = {
  async getFileHandle(name, opts) {
    if (!files.has(name) && !opts?.create) throw new Error('missing ' + name)
    return {
      async getFile() {
        const data = files.get(name)
        return { arrayBuffer: async () => data.slice(0) }
      },
      async createWritable() {
        let data = new ArrayBuffer(0)
        return {
          async write(v) {
            data = ArrayBuffer.isView(v) ? v.buffer.slice(0) : v.slice(0)
          },
          async close() {
            spend()
            files.set(name, data)
          }
        }
      }
    }
  },
  async removeEntry(name) {
    spend()
    files.delete(name)
  }
}

const storage = {
  loadKv: async (key, fallback) => (kv.has(key) ? structuredClone(kv.get(key)) : fallback),
  saveKv: async (key, value) => {
    if (budget <= 0) return false
    budget--
    kv.set(key, structuredClone(value))
    return true
  }
}

function load(file, deps) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const exports = {}
  new Function('require', 'exports', 'navigator', code)((id) => deps[id], exports, {
    storage: { getDirectory: async () => dir }
  })
  return exports
}

const merge = load('packages/barsmith-data-adapters/src/merge.ts', {})
const store = load('packages/barsmith-ui/src/data/datasetStore.ts', {
  '@barsmith/data-adapters': merge,
  './storage': storage,
  './datasetCodec': load('packages/barsmith-ui/src/data/datasetCodec.ts', {})
})

let fail = 0
const check = (name, ok) => {
  if (!ok) {
    fail++
    console.log('FAIL ' + name)
  }
}
const bars = (from, to, c = 1) =>
  Array.from({ length: to - from }, (_, i) => ({
    time: (from + i) * 60,
    open: c,
    high: c + 1,
    low: c - 1,
    close: c + ((from + i) % 7),
    volume: (from + i) % 11
  }))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const read = async (name) => (await store.loadDataset(name))?.bars

let seed = 7
const rand = (n) => (seed = (seed * 48271) % 2147483647) % n

async function sequences() {
  let lo = 1000000
  let hi = lo + 30000
  let model = bars(lo, hi)
  await store.saveDataset('a', model, true)
  for (let step = 0; step < 12; step++) {
    const n = 1 + rand(20000)
    if (rand(2)) {
      const add = bars(hi - 1, hi + n, 2 + step)
      await store.appendBars('a', add)
      model = merge.mergeBars(model, add, 'merge')
      hi += n
    } else {
      const add = bars(lo - n, lo, 2 + step)
      await store.prependBars('a', add)
      model = add.concat(model)
      lo -= n
    }
    check('step ' + step + ' bars', same(await read('a'), model))
    const w = await store.loadDatasetBefore('a', model.length - 5, 40000)
    check('step ' + step + ' window', same(w.bars, model.slice(w.start, model.length - 5)))
  }
  await store.saveDataset('b', model)
  const chunks = (name) => {
    const gen = (kv.get('dataset-index').find((d) => d.name === name).gen ?? 0) || 0
    const prefix = 'ds-' + name + (gen ? '#g' + gen : '') + '.'
    return [...files.keys()]
      .filter((f) => f.startsWith(prefix))
      .sort()
      .map((f) => Buffer.from(files.get(f)).toString('base64'))
  }
  check('bytes equal a full save', same(chunks('a'), chunks('b')))
}

async function cutOff(label, write, expected) {
  for (let cut = 0; cut < 12; cut++) {
    files.clear()
    kv.clear()
    const before = bars(100000, 170000)
    await store.saveDataset('c', before, true)
    budget = cut
    await write().catch(() => {})
    budget = Infinity
    const got = await read('c')
    check(label + ' cut ' + cut, same(got, before) || same(got, expected(before)))
  }
}

// an interrupted append leaves a prefix of the result, and appending again completes it
async function cutOffAppend() {
  const before = bars(100000, 170000)
  const add = bars(169999, 210000, 5)
  const full = merge.mergeBars(before, add, 'merge')
  for (let cut = 0; cut < 6; cut++) {
    files.clear()
    kv.clear()
    await store.saveDataset('c', before, true)
    budget = cut
    await store.appendBars('c', add).catch(() => {})
    budget = Infinity
    const got = await read('c')
    const kept = got.slice(0, before.length - 1)
    check('append cut ' + cut + ' keeps history', same(kept, before.slice(0, -1)))
    await store.appendBars('c', add)
    check('append cut ' + cut + ' recovers', same(await read('c'), full))
  }
}

// a cache too old for the newest window is set aside, then joined when panning back reaches it
async function staleCache() {
  files.clear()
  kv.clear()
  const market = { latest: async () => bars(9000, 9100) }
  const repo = load('packages/barsmith-ui/src/bars/barRepo.ts', {
    '@barsmith/data-adapters': { ...merge, market },
    '../data/datasetStore': store
  })
  const remote = { id: 'x:y', key: 'x:y', step: 60 }
  await store.saveDataset('x:y', bars(1000, 2000))
  check('stale window', same(await repo.openWindow(remote, 100), bars(9000, 9100)))
  check('stale block kept', same(await read('x:y~60000'), bars(1000, 2000)))
  const got = await repo.olderBars(remote, 540000, 100, async () => ({ bars: bars(1999, 9000) }))
  check('joined chunk', same(got.bars, bars(8900, 9000)))
  check('joined store', same(await read('x:y'), bars(1000, 9100)))
  check('block removed', (await read('x:y~60000')) === undefined)
}

// the test lab's own checks (needs .smoke-da from test:adapters)
async function labCases() {
  files.clear()
  kv.clear()
  const adapters = require('../.smoke-da/index.js')
  const mem = new Map()
  const local = {
    getObject: (k, f) => (mem.has(k) ? JSON.parse(mem.get(k)) : f),
    setObject: (k, v) => void mem.set(k, JSON.stringify(v)),
    getString: (k, f) => (mem.has(k) ? mem.get(k) : f),
    setString: (k, v) => void mem.set(k, v),
    remove: (k) => void mem.delete(k)
  }
  const deps = {
    '@barsmith/data-adapters': adapters,
    '../data/datasetStore': store,
    '../data': { local }
  }
  deps['../bars/barRepo'] = load('packages/barsmith-ui/src/bars/barRepo.ts', deps)
  const testLab = load('packages/barsmith-ui/src/dev/testLab.ts', deps)
  for (const r of await testLab.runChecks()) check('lab: ' + r.name, r.ok)
}

async function main() {
  await sequences()
  await cutOffAppend()
  const older = bars(60000, 100000, 3)
  await cutOff(
    'prepend',
    () => store.prependBars('c', older),
    (b) => older.concat(b)
  )
  const next = bars(100000, 170000, 4)
  await cutOff(
    'rewrite',
    () => store.saveDataset('c', next),
    () => next
  )
  await staleCache()
  await labCases()
  console.log(fail ? fail + ' failures' : 'DATASTORE OK')
  process.exitCode = fail ? 1 : 0
}
main()

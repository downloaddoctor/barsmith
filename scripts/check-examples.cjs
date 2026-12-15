// Runs docs/examples/*.ops (UI showcases) and docs/tests/*.ops (granular regression scripts) through the compiled SmithScript toolchain (built by pnpm test:lang into .smoke/).
const fs = require('fs')
const path = require('path')
const { execute } = require('../.smoke/index.js')

// vm.ts switches on literal opcodes (V8 only builds a jump table for literals): keep them in sync.
function checkOpcodes() {
  const src = (f) =>
    fs.readFileSync(path.join(__dirname, '..', 'packages', 'smithscript-lang', 'src', f), 'utf8')
  const pairs = (re, text) => [...text.matchAll(re)].map((m) => [m[1], m[2]])
  const defined = new Map(pairs(/const (OP_\w+) = (\d+)/g, src('opcodes.ts')))
  const used = pairs(/case (\d+) \/\* (OP_\w+) \*\//g, src('vm.ts'))
  const bad = used.filter(([n, name]) => defined.get(name) !== n)
  if (bad.length || used.length !== defined.size) {
    throw new Error('vm.ts opcode literals differ from opcodes.ts')
  }
}
checkOpcodes()

function makeData(n) {
  const d = { time: [], open: [], high: [], low: [], close: [], volume: [] }
  let p = 100
  for (let i = 0; i < n; i++) {
    const o = p
    const c = o + Math.sin(i / 7) + (i % 3) * 0.1
    d.time.push(1700000000 + i * 60)
    d.open.push(o)
    d.high.push(Math.max(o, c) + 0.5)
    d.low.push(Math.min(o, c) - 0.5)
    d.close.push(c)
    d.volume.push(100 + (i % 10))
    p = c
  }
  return d
}

const files = ['examples', 'tests']
  .map((d) => path.join(__dirname, '..', 'docs', d))
  .flatMap((dir) =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.ops'))
      .sort()
      .map((f) => path.join(dir, f))
  )
let failed = 0
for (const bars of [300, 5000]) {
  const data = makeData(bars)
  for (const file of files) {
    const f = path.basename(path.dirname(file)) + '/' + path.basename(file)
    try {
      const r = execute(fs.readFileSync(file, 'utf8'), data)
      if (process.env.VERBOSE) {
        console.log(
          'OK   ' +
            bars +
            ' ' +
            f +
            ' series=' +
            r.series.filter(Boolean).length +
            ' hlines=' +
            r.hlines.length
        )
      }
    } catch (e) {
      failed++
      console.log('FAIL ' + bars + ' ' + f + ': ' + e.message)
    }
  }
}
console.log(files.length + ' scripts, ' + failed + ' failures')
process.exitCode = failed ? 1 : 0

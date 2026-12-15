// Manual check: node scripts/partial-check.cjs (run pnpm test:lang first)
// 3-lot entry, ~100 volume per bar. limit=0 fills at once; limit=0.5 fills 0.5 per bar, so closing
// after 3 bars leaves 1.5 lots and the unfilled remainder is dropped.
const { execute } = require('../.smoke/index.js')
const d = { time: [], open: [], high: [], low: [], close: [], volume: [] }
for (let i = 0; i < 40; i++) {
  d.time.push(1700000000 + i * 60)
  d.open.push(100)
  d.high.push(101)
  d.low.push(99)
  d.close.push(100)
  d.volume.push(100)
}
const src = (lim) =>
  'strategy("t", volume_limit_pct=' +
  lim +
  ')\nif barstate.isfirst\n    strategy.entry("L", strategy.long, 3)\nif bar_index == 2\n    strategy.close("L")\nplot(close, "c")\n'
for (const lim of [0, 0.5]) {
  const r = execute(src(lim), d)
  console.log(
    'limit=' +
      lim +
      ' trades(entryBar,exitBar,qty)=' +
      JSON.stringify(r.trades.map((t) => [t.entryBar, t.exitBar, t.qty]))
  )
}

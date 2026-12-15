import { execute } from './index'

const source = `var sum = 0
for i = 1 to 5 {
    sum = sum + i
    plot(sum)
}
`

const result = execute(source)
console.log(JSON.stringify(result))
const expected = [1, 3, 6, 10, 15]
if (JSON.stringify(result.plots) !== JSON.stringify(expected)) {
  throw new Error(
    `Unexpected plot values: got [${result.plots.join(', ')}], ` +
      `expected [${expected.join(', ')}]`
  )
}
const barSource = `for i = 0 to bars() - 1
    plot(close(i))
`
const barResult = execute(barSource, {
  time: [1700000000, 1700000060, 1700000120],
  open: [1, 2, 3],
  high: [2, 3, 4],
  low: [0.5, 1.5, 2.5],
  close: [10, 20, 30],
  volume: [100, 200, 300]
})
if (JSON.stringify(barResult.plots) !== JSON.stringify([10, 20, 30])) {
  throw new Error(
    `Unexpected bar plots: got [${barResult.plots.join(', ')}], expected [10, 20, 30]`
  )
}
const flowResult = execute(`var n = 0
var evens = 0
while n < 10 {
    n = n + 1
    if n % 2 == 1 { continue }
    if n > 8 { break }
    evens = evens + 1
}
if !(evens == 4) { plot(-1) } else { plot(max(abs(-3), pow(2, 3))) }
`)
if (JSON.stringify(flowResult.plots) !== JSON.stringify([8])) {
  throw new Error(`Unexpected flow plots: got [${flowResult.plots.join(', ')}], expected [8]`)
}
const taResult = execute(
  `plot(ta.sma(close, 2))
plot(ta.highest(high, 3))
`,
  {
    time: [1, 2, 3],
    open: [1, 1, 1],
    high: [5, 9, 7],
    low: [1, 2, 0],
    close: [10, 20, 30],
    volume: [1, 1, 1]
  }
)
const taValues = JSON.stringify(taResult.series.map((s) => s.values))
if (
  taValues !==
  JSON.stringify([
    [null, 15, 25],
    [null, null, 9]
  ])
) {
  throw new Error('Unexpected ta series: ' + taValues)
}
const fnResult = execute(`fn sq(x) { return x * x }
fn fact(n) {
    if n <= 1 { return 1 }
    return n * fact(n - 1)
}
plot(sq(4))
plot(fact(5))
`)
if (JSON.stringify(fnResult.plots) !== JSON.stringify([16, 120])) {
  throw new Error(`Unexpected fn plots: got [${fnResult.plots.join(', ')}], expected [16, 120]`)
}
const arrResult = execute(`var a = [3, 1, 2]
push(a, 10)
a[1] = 7
plot(len(a))
plot(a[1] + a[3])
`)
if (JSON.stringify(arrResult.plots) !== JSON.stringify([4, 17])) {
  throw new Error(`Unexpected array plots: got [${arrResult.plots.join(', ')}], expected [4, 17]`)
}
const compoundResult = execute(`var x = 1
x += 2
x *= 3
x -= 1
x /= 2
plot(x)
var a = [1, 2]
a[0] += 10
plot(a[0])
`)
if (
  JSON.stringify(compoundResult.plots) !== JSON.stringify([4, 11]) ||
  JSON.stringify(compoundResult.series[1].values) !== JSON.stringify([11])
) {
  throw new Error('Unexpected compound assignment results: ' + JSON.stringify(compoundResult))
}

const multiLineCond = execute(`var total = 0
flag_selected_show = true
flag_c_show = false
flag_e_show = true
flag_ce_show = false
if (flag_selected_show)
    if ("A" == "A" and not flag_c_show) or
         ("A" == "B" and not flag_e_show) or
         ("A" == "C" and not flag_ce_show)
        total += 1
plot(total)
`)
if (JSON.stringify(multiLineCond.plots) !== JSON.stringify([1])) {
  throw new Error('Unexpected multi-line condition result: ' + JSON.stringify(multiLineCond))
}
const multiLineCondFalse = execute(`var total = 0
flag_c_show = false
flag_e_show = true
flag_ce_show = false
if (false and not flag_c_show) or
     (false and not flag_e_show) or
     (false and not flag_ce_show)
    total += 1
plot(total)
`)
if (JSON.stringify(multiLineCondFalse.plots) !== JSON.stringify([0])) {
  throw new Error(
    'Unexpected multi-line condition (false) result: ' + JSON.stringify(multiLineCondFalse)
  )
}
// Exact pattern from the user's report: `else if` at the same indent as its
// `if`, a multi-line condition broken outside parens, and an indented body
// with no braces. This must not produce a stray "{" token.
const elseIndentResult = execute(`flag_selected_show = true
flag_c_show = false
flag_e_show = true
flag_ce_show = false
var total = 0
if (flag_selected_show == flag_selected_show)
    total := 1
else if flag_selected_show
    if ("A" == "A" and not flag_c_show) or
         ("A" == "B" and not flag_e_show) or
         ("A" == "C" and not flag_ce_show)
        total += 1
plot(total)
`)
if (JSON.stringify(elseIndentResult.plots) !== JSON.stringify([1])) {
  throw new Error('Unexpected else/if indentation result: ' + JSON.stringify(elseIndentResult))
}
const elseIndentTakeElse = execute(`flag_selected_show = true
flag_c_show = false
flag_e_show = true
flag_ce_show = false
var total = 0
if (flag_selected_show == false)
    total := 1
else if flag_selected_show
    if ("A" == "A" and not flag_c_show) or
         ("A" == "B" and not flag_e_show) or
         ("A" == "C" and not flag_ce_show)
        total += 1
plot(total)
`)
if (JSON.stringify(elseIndentTakeElse.plots) !== JSON.stringify([1])) {
  throw new Error('Unexpected else/if (else branch) result: ' + JSON.stringify(elseIndentTakeElse))
}
const inputResult = execute(`var p = input.int("len", 3)
hline(5)
plot(p)
`)
if (
  JSON.stringify(inputResult.plots) !== JSON.stringify([3]) ||
  JSON.stringify(inputResult.hlines) !== JSON.stringify([5])
) {
  throw new Error('Unexpected input/hline result: ' + JSON.stringify(inputResult))
}
const ternResult = execute(`var x = 5
x := x > 3 ? 10 : 20
plot(x)
plot(x < 3 ? 1 : 2)
`)
if (JSON.stringify(ternResult.plots) !== JSON.stringify([10, 2])) {
  throw new Error('Unexpected ternary plots: ' + JSON.stringify(ternResult.plots))
}
const barModeResult = execute(
  `var total = 0
total := total + close
plot(close - close[1])
plot(total)
`,
  {
    time: [1, 2, 3],
    open: [1, 1, 1],
    high: [1, 1, 1],
    low: [1, 1, 1],
    close: [10, 20, 35],
    volume: [1, 1, 1]
  }
)
const barModeValues = JSON.stringify(barModeResult.series.map((s) => s.values))
if (
  barModeValues !==
  JSON.stringify([
    [null, 10, 15],
    [10, 30, 65]
  ])
) {
  throw new Error('Unexpected bar-mode series: ' + barModeValues)
}
const titled = execute(
  `plot(close, 'px', color.red)
plot(close[1], 'prev')
`,
  {
    time: [1, 2],
    open: [1, 1],
    high: [1, 1],
    low: [1, 1],
    close: [5, 6],
    volume: [1, 1]
  }
)
if (
  titled.series.length !== 2 ||
  titled.series[0].title !== 'px' ||
  titled.series[0].color !== '#f23645' ||
  JSON.stringify(titled.series[0].values) !== '[5,6]' ||
  JSON.stringify(titled.series[1].values) !== '[null,5]'
) {
  throw new Error('Unexpected plot series: ' + JSON.stringify(titled.series))
}
const bsData = {
  time: [1, 2, 3],
  open: [1, 1, 1],
  high: [1, 1, 1],
  low: [1, 1, 1],
  close: [1, 2, 3],
  volume: [1, 1, 1]
}
const bsSrc = `plot(barstate.isfirst ? 1 : 0)
plot(barstate.islast ? 1 : 0, 'last')
plot(barstate.isconfirmed ? 1 : 0, 'conf')
`
const bsHist = execute(bsSrc, bsData)
const bsLive = execute(bsSrc, bsData, { live: true })
if (
  JSON.stringify(bsHist.series[0].values) !== '[1,0,0]' ||
  JSON.stringify(bsHist.series[1].values) !== '[0,0,1]' ||
  JSON.stringify(bsHist.series[2].values) !== '[1,1,1]' ||
  JSON.stringify(bsLive.series[2].values) !== '[1,1,0]'
) {
  throw new Error('Unexpected barstate result: ' + JSON.stringify([bsHist.series, bsLive.series]))
}
const strExtras = execute(`a = str.split('x,y,z', ',')
plot(len(a))
plot(str.length(a[1]))
plot(str.length(str.replace('aaa', 'a', 'b')))
plot(str.length(str.substring('Hello World', 0, 5)))
plot(str.contains(str.substring('Hello World', 0, 5), 'Hell') ? 1 : 0)
`)
if (JSON.stringify(strExtras.plots) !== JSON.stringify([3, 1, 3, 5, 1])) {
  throw new Error('Unexpected str extras: ' + JSON.stringify(strExtras.plots))
}
const taExtras = execute(
  `[plus, minus, adx] = ta.dmi(14)
[basis, upper, lower] = ta.kc(close, 5, 2)
plot(plus)
plot(minus)
plot(adx)
plot(basis)
plot(upper)
plot(lower)
plot(ta.hma(close, 4))
plot(ta.swma(close))
plot(ta.tsi(close, 3, 6))
plot(ta.sar(0.02, 0.02, 0.2))
`,
  {
    time: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    open: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    high: [2, 3, 2, 4, 3, 5, 4, 6, 5, 7],
    low: [0, 1, 0, 2, 1, 3, 2, 4, 3, 5],
    close: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
    volume: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100]
  }
)
if (taExtras.series.length !== 10) {
  throw new Error('Unexpected ta extras series count: ' + taExtras.series.length)
}
for (const ps of taExtras.series) {
  if (ps.values.length !== 10) {
    throw new Error('Unexpected ta extras series length: ' + ps.values.length)
  }
}
console.log('SMOKE OK')

// node scripts/paper-check.mjs
import assert from 'node:assert/strict'
import {
  emptyPaper,
  fill,
  levelError,
  restingType,
  tick
} from '../packages/barsmith-ui/src/trading/paperEngine.ts'

let s = fill(emptyPaper(), 'a', 'BUY', 10, 100, 95, 110)
assert.equal(tick(s, 'a', 100), s)
s = tick(s, 'a', 94)
assert.equal(s.positions.a, undefined)
assert.equal(s.realized, -60)

s = fill(emptyPaper(), 'a', 'SELL', 5, 100, 105, 90)
s = tick(s, 'a', 89)
assert.equal(s.realized, 55)

s = fill(fill(emptyPaper(), 'a', 'BUY', 10, 100), 'a', 'SELL', 15, 110)
assert.equal(s.positions.a.qty, -5)
assert.equal(s.positions.a.avg, 110)
assert.equal(s.realized, 100)

s = {
  ...emptyPaper(),
  orders: [{ id: '1', sym: 'a', side: 'BUY', type: 'LIMIT', qty: 1, price: 90 }]
}
assert.equal(tick(s, 'a', 91), s)
assert.equal(tick(s, 'a', 89).positions.a.avg, 89)

assert.ok(levelError('BUY', 100, 101))
assert.ok(levelError('SELL', 100, undefined, 101))
assert.equal(levelError('BUY', 100, 99, 101), null)
assert.equal(restingType('BUY', 90, 100), 'LIMIT')
assert.equal(restingType('BUY', 110, 100), 'STOP')
assert.equal(restingType('SELL', 110, 100), 'LIMIT')
assert.equal(restingType('SELL', 90, 100), 'STOP')
console.log('paper engine ok')

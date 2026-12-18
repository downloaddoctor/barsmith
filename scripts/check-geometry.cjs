// Unit checks for drawing geometry (hit-test helpers): compile with tsc to .smoke-geo, then run.
const { execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..')
execSync(
  'pnpm --filter @barsmith/ui exec tsc src/components/drawing/geometry.ts --outDir ../../.smoke-geo --module commonjs --target ES2022 --moduleResolution node --skipLibCheck --esModuleInterop',
  { cwd: root, stdio: 'inherit' }
)
const find = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      const r = find(p)
      if (r) return r
    } else if (e.name === 'geometry.js' && p.includes('drawing')) return p
  }
  return null
}
const file = find(path.join(root, '.smoke-geo'))
if (!file) throw new Error('geometry.js not found in .smoke-geo')
const { pointInPoly, distToSegment, buildGeometry } = require(file)
let fail = 0
const eq = (name, a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    fail++
    console.log('FAIL ' + name + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b))
  }
}
const sq = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 }
]
eq('poly inside', pointInPoly(5, 5, sq), true)
eq('poly outside', pointInPoly(15, 5, sq), false)
eq('seg on line', distToSegment(5, 0, 0, 0, 10, 0), 0)
eq('seg perpendicular', distToSegment(5, 3, 0, 0, 10, 0), 3)
eq('seg past the end', distToSegment(13, 4, 0, 0, 10, 0), 5)
eq('seg zero length', distToSegment(3, 4, 0, 0, 0, 0), 5)
// a drawing is selectable only near its lines: the middle of a large rect must be far from every segment
const far = (geo, x, y) =>
  Math.min(...geo.segs.map((s) => distToSegment(x, y, s.x1, s.y1, s.x2, s.y2)))
const rect = buildGeometry(
  'rect',
  [
    { x: 100, y: 100 },
    { x: 500, y: 400 }
  ],
  800,
  600,
  undefined
)
eq('rect has 4 sides', rect.segs.length, 4)
eq('rect centre away from lines', far(rect, 300, 250) > 22, true)
eq('rect edge on a line', far(rect, 300, 100) < 1, true)
const chan = buildGeometry(
  'channel',
  [
    { x: 100, y: 300 },
    { x: 400, y: 200 },
    { x: 250, y: 400 }
  ],
  800,
  600,
  undefined
)
eq('channel has lines', chan.segs.length >= 2, true)
console.log(fail ? fail + ' failures' : 'GEOMETRY OK')
process.exitCode = fail ? 1 : 0

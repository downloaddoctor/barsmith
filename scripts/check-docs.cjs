// Doc drift check (node scripts/check-docs.cjs): every src/... file path named in an AGENTS.md must exist.
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..')
const pk = path.join(root, 'packages')
const guides = [path.join(root, 'AGENTS.md')]
for (const d of fs.readdirSync(pk)) {
  const g = path.join(pk, d, 'AGENTS.md')
  if (fs.existsSync(g)) guides.push(g)
}
let fail = 0
for (const g of guides) {
  const pkgDir = path.dirname(g) === root ? null : path.dirname(g)
  const text = fs.readFileSync(g, 'utf8')
  const seen = new Set()
  const re =
    /(?<![A-Za-z0-9_.\/-])((?:packages\/[a-z-]+\/)?src\/[A-Za-z0-9_\/.-]+\.(?:tsx?|cjs|mjs))/g
  let m
  while ((m = re.exec(text))) {
    const rel = m[1]
    if (seen.has(rel)) continue
    seen.add(rel)
    let ok
    if (rel.startsWith('packages/')) ok = fs.existsSync(path.join(root, rel))
    else if (pkgDir) ok = fs.existsSync(path.join(pkgDir, rel))
    else ok = fs.readdirSync(pk).some((d) => fs.existsSync(path.join(pk, d, rel)))
    if (!ok) {
      fail++
      console.log('STALE ' + path.relative(root, g) + ': ' + rel)
    }
  }
}
console.log(fail ? 'DOCS FAIL (' + fail + ')' : 'DOCS OK (' + guides.length + ' guides)')
process.exit(fail ? 1 : 0)

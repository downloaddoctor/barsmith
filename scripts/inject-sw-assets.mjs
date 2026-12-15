import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const swPath = join(dist, 'sw.js')

const collect = (dir, prefix = '') => {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) out.push(...collect(full, `${prefix}${entry}/`))
    else out.push(`${prefix}${entry}`)
  }
  return out
}

const assets = collect(join(dist, 'assets'), 'assets/').map((f) => {
  const posix = f.split(String.fromCharCode(92)).join('/')
  return `  './${posix}',`
})

let sw = readFileSync(swPath, 'utf8')
const marker = '// __ASSET_PLACEHOLDER__'
if (!sw.includes(marker)) {
  throw new Error('Asset placeholder not found in dist/sw.js')
}
// The last static entry has no trailing comma (prettier strips it), so add one before the injected assets.
const at = sw.indexOf(marker)
const before = sw.slice(0, at).trimEnd()
sw =
  before +
  (before.endsWith(',') ? '' : ',') +
  '\n' +
  assets.join('\n') +
  sw.slice(at + marker.length)
// Unique cache name per build so a stale cache-first bundle can never survive a rebuild.
sw = sw.replace('__BUILD_VERSION__', 'barsmith-' + Date.now().toString(36))
writeFileSync(swPath, sw)
console.log(`Injected ${assets.length} assets into sw.js`)

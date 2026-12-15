// Builds scripts/sync-hub.cjs (plain CommonJS, no dependencies) from packages/barsmith-ui/syncHub.ts, so the offline
// server (barsmith-proxy.cjs) runs the same device hub as the Vite plugin. Run: node scripts/gen-sync-hub.mjs
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'

const ui = new URL('../packages/barsmith-ui/', import.meta.url)
const ts = createRequire(new URL('package.json', ui))('typescript')
const src = readFileSync(new URL('syncHub.ts', ui), 'utf8')
const out = ts.transpileModule(src, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    removeComments: false
  }
})
const banner =
  "'use strict'\n// GENERATED from packages/barsmith-ui/syncHub.ts by scripts/gen-sync-hub.mjs. Do not edit by hand.\n"
writeFileSync(
  new URL('sync-hub.cjs', import.meta.url),
  banner + out.outputText.replace(/^"use strict";\r?\n/, '')
)
console.log('sync-hub.cjs written')

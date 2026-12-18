import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { hostProxy } from './hostProxy'
import { syncHub } from './syncHub'

// publishes scripts/barsmith-proxy.cjs next to the app (build output only) so the launchers can download it from a live host
const proxyAsset = (): Plugin => ({
  name: 'barsmith-proxy-asset',
  // dev: serve the same file so a launcher downloaded from the dev page can fetch it (?useProxy=true flow)
  configureServer(server) {
    server.middlewares.use('/barsmith-proxy.cjs', (_req, res) => {
      res.setHeader('content-type', 'text/javascript; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(readFileSync(new URL('../../scripts/barsmith-proxy.cjs', import.meta.url)))
    })
    server.middlewares.use('/sync-hub.cjs', (_req, res) => {
      res.setHeader('content-type', 'text/javascript; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(readFileSync(new URL('../../scripts/sync-hub.cjs', import.meta.url)))
    })
  },
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'barsmith-proxy.cjs',
      source: readFileSync(new URL('../../scripts/barsmith-proxy.cjs', import.meta.url))
    })
    this.emitFile({
      type: 'asset',
      fileName: 'sync-hub.cjs',
      source: readFileSync(new URL('../../scripts/sync-hub.cjs', import.meta.url))
    })
  }
})

// Opt-in cross-origin isolation via `--mode isolate` (pnpm prod, pnpm dev:isolate). Off by default so normal dev
// is unaffected. 'credentialless' avoids the require-corp restrictions on embedded frames and workers.
export default defineConfig(({ mode }) => {
  const headers: Record<string, string> = {
    'Service-Worker-Allowed': '/',
    ...(mode === 'isolate'
      ? {
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'credentialless'
        }
      : {})
  }
  // Provider hosts without CORS (Yahoo) are reached through the generic /proxy/<host>/... route of hostProxy.ts.
  return {
    plugins: [react(), tailwindcss(), hostProxy(), syncHub(), proxyAsset()],
    base: './',
    build: {
      outDir: '../../dist',
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
              return 'react'
            }
            if (id.includes('barsmith-chart-engine')) return 'chart-engine'
            if (id.includes('barsmith-data-adapters')) return 'data-adapters'
          }
        }
      }
    },
    server: { headers },
    preview: { headers }
  }
})

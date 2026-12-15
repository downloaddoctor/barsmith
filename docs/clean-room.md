# Clean-room compliance checklist

Verified against the source tree (re-run the greps before each release).

## Code and assets

- [x] No TradingView libraries, Pine Script runtime or assets: the chart engine, SmithScript lexer/parser/VM and UI are written in this repo
- [x] Runtime dependencies are permissive: react, react-dom, zustand (MIT)
- [x] Build-time only dependencies: vite, typescript, tailwindcss, @vitejs/plugin-react, lucide-static (icons, ISC)
- [x] Code license: MIT (LICENSE, package.json)
- [ ] SmithScript keeps Pine-style syntax (indicator, strategy, ta.*, plot, :=); before publishing, remove 'Pine Script' and 'TradingView' wording from the UI, README and docs, and do not copy their docs or scripts
- [ ] Branding: published app needs its own accent and candle colours (current #2962ff, #26a69a, #ef5350, black panels are TradingView-like) and its own logo

## Network

- [x] No analytics, crash reporting or telemetry in packages/
- [x] No bundled market data: the app starts empty and loads the newest candles of the default provider symbol (or the last opened dataset); users may also import their own CSV/JSON; provider fetches go through data-adapters api.ts
- [x] The service worker only serves same-origin requests (public/sw.js)
- [x] MCP bridge (mcpBridge.ts) is opt-in via ?mcp=<port>.<token> and talks to 127.0.0.1 only; without that URL parameter it makes no request
- [ ] Network tab shows zero external requests after first load (verify in the browser)

## Bundled dataset

- [x] btcusd-1m.json removed from the build, sw.js precache and index (public/data/ is gitignored); the file stays local only
- [x] README data note: no data is bundled; imported data is the user's responsibility and the MIT license covers code only

## Release checks (manual)

- [ ] Airplane-mode reload works after the first visit (production build: pnpm build, then pnpm --filter @barsmith/ui preview --port 4173)
- [ ] Mid-tier laptop benchmark recorded (?bars=100000&bench=1)

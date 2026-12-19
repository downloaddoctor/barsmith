# Barsmith — project guide

## PROJECT
pnpm monorepo; browser-only charting app with SmithScript scripting, backtester, paper trading, device sync and an MCP bridge
per-package detail — packages/<pkg>/AGENTS.md (read the one you work in; module-level facts live there)
architecture docs — docs/architecture/ (modules.json = machine-readable dependency rules)
dependency check — pnpm test:arch (static cycles + forbidden module edges; type-only imports and lazy import() are ignored)

## DIRECTORY
packages/
 barsmith-data-adapters/ — providers, market layer, parsers, merge and gap tools; no DOM; detail in its AGENTS.md
 barsmith-ui/ — React app shell + charting UI (Tailwind v4)
 smithscript-lang/ — SmithScript toolchain (lexer, parser, typechecker, compiler, VM)
 barsmith-chart-engine/ — WebGL2/Canvas2D renderer + viewport math + chart types
 barsmith-backtester/ — headless backtester (no UI/DOM); detail in its AGENTS.md
 barsmith-ai-runtime/ — placeholder, no code yet
 barsmith-pwa/ — placeholder; SW/manifest actually live in barsmith-ui/public
scripts/
 backtest.cjs — manual: node scripts/backtest.cjs <file.ops> [--data=path.json] [--bars=N] [--input=k=v] [--full] → one JSON line (metrics; --full adds trades/equity/drawdown); run pnpm bt:build first (compiles backtester to .smoke-bt/, gitignored)

 mcp-server.cjs — MCP stdio relay (zero deps, no logic/data): advertises mcp-schemas.cjs and forwards every tools/call to the open app via mcp-bridge.cjs; image results become MCP image content; run pnpm mcp; smoke test pnpm test:mcp (fake app); manual driver pnpm mcp:call
 mcp-schemas.cjs — tool catalogue (datasets/use_dataset/dataset_info/get_bars/summarize/run_backtest/sweep/walk_forward/monte_carlo/final_holdout/save_experiment/list_experiments/get_experiment/compare_experiments/annotate/render_chart); keep names in sync with barsmith-ui/src/mcp/mcpTools.ts
 mcp-bridge.cjs — HTTP/SSE on 127.0.0.1:$BARSMITH_PORT (default 7391), token $BARSMITH_TOKEN or random (printed on stderr), Origin check ($BARSMITH_ORIGINS adds origins); POST /result returns answers; no app connected = error
 mcp-call.cjs — manual driver: launches the relay, waits for the tab, calls a sample tool sequence
 gen-icon-data.mjs — build-time: lucide-static → packages/barsmith-ui/src/components/iconData.ts
 gen-icons.mjs — manual: node scripts/gen-icons.mjs writes the logo (icon.svg + icon-192/512.png + icon-maskable-512.png full-bleed) from analytic shapes (white tile, thick black rising arrow; maskable = arrow scaled to 70% on a full-bleed tile); not part of build; the TopBar brand mark is NOT this file but an inline SVG using var(--color-bg) tile + var(--color(--color-accent) arrow, so it follows the theme
 run-script.cjs — manual: node scripts/run-script.cjs <file> [bars=300] runs one SmithScript/Pine file through .smoke and prints series/draws/bgcolors counts or the error (run pnpm test:lang first)
 inject-sw-assets.mjs — post-build injects hashed asset list into dist/sw.js
 fetch-yahoo.mjs — manual: node scripts/fetch-yahoo.mjs [name=symbol ...] (default btcusd=BTC-USD ethusd=ETH-USD gold=GC=F) → .barsmith/<name>-1m.json (gitignored personal samples; import through the app) as [time,o,h,l,c,v][]; 1m, last ~29 days
docs/ — architecture.md and file-tree.md (historical sketches), smithscript-grammar.ebnf, milestones.md, clean-room.md; docs/ is tracked in git (examples/ and tests/ hold the .ops scripts used by test:examples)
docs/architecture/ — modules.json (dependency rules, used by scripts/check-arch.cjs); overview, directory-structure, module-dependencies, data-flow, execution-lifecycle
dist/ — build output (gitignored); deployable to any static host

## ENTRY-POINTS
packages/barsmith-ui/src/main.tsx — app bootstrap
packages/barsmith-ui/src/App.tsx — layout; owns data and timeframe state; ChartStage (in App.tsx) subscribes to the viewport store (src/chart/viewportStore.ts)
packages/barsmith-ui/public/sw.js — service worker
packages/barsmith-chart-engine/src/index.ts — exports ChartRenderer, viewport helpers, axis helpers
detail — packages/barsmith-ui/AGENTS.md ENTRY-POINTS

## MODULES
smithscript-lang — leaf; lexer, parser, typechecker, compiler, VM; packages/smithscript-lang/AGENTS.md
data-adapters — leaf; providers, market layer, parsers; packages/barsmith-data-adapters/AGENTS.md
chart-engine → data-adapters (types only); packages/barsmith-chart-engine/AGENTS.md
backtester → smithscript-lang (relative import); packages/barsmith-backtester/AGENTS.md
ui → all of the above; packages/barsmith-ui/AGENTS.md
ui layering — data < state < theme < (chart, bars, script, alerts, trading, workspace, mcp, dev) < sync < components < app; exact allow lists in docs/architecture/modules.json

## ARCHITECTURE
browser-only; zero network calls at runtime after first load (except the Inter font from Google Fonts, cached by the SW after first load)
AI — none yet; planned WASM/WebGPU-only inference
import rules — a ui folder may import only the folders listed for it in docs/architecture/modules.json; logic folders never import components
toasts — logic raises toasts through window event PRICE_EVENT (alerts/toastEvents.ts); components/AlertToasts.tsx renders them
lab flag — data/lab.ts LAB (?demo=true) is a leaf; dev/testLab.ts re-exports it; bars/remoteData.ts bootstrap(prepare?) receives the lab start hook from App.tsx
cross-package imports — relative on purpose: bt:build and test:lang compile without tsconfig paths
rendering, workers, storage, MCP, PWA, UI details — packages/barsmith-ui/AGENTS.md ARCHITECTURE

## SCHEMA
Bar — packages/barsmith-chart-engine/AGENTS.md
RunResult, InputDef, FillDef, PlotSeries, RunOptions, SeriesData — packages/smithscript-lang/AGENTS.md
Drawing, worker messages, PRECACHE — packages/barsmith-ui/AGENTS.md

## ENV
node >=20 (v26.5.0 present)
pnpm 12; workspace via pnpm-workspace.yaml; allowBuilds.esbuild=true required for postinstall
host OS — Windows; use \ paths; prefer single commands over && chains in cmd runs
build — pnpm build → dist/ (vite outDir ../dist; base './' so file:// works); icon generation removed from build
test:adapters — scripts/check-adapters.cjs builds barsmith-data-adapters into .smoke-da/ (gitignored) and checks parse/export/gaps/merge
test:lang — root script compiles & runs smithscript-lang smoke test; expects plots [1,3,6,10,15]
test:geometry — scripts/check-geometry.cjs compiles components/drawing/geometry.ts into .smoke-geo/ (gitignored) and checks hit-test helpers and that rect/channel interiors are far from their lines
test:examples — node scripts/check-examples.cjs (prints failures + summary; VERBOSE env = per-script OK); pnpm format runs --log-level warn; runs docs/examples/*.ops and docs/tests/*.ops at 300 and 5000 bars; imports .smoke build, so run test:lang first
dev — pnpm dev → vite http://localhost:5173
format — prettier (singleQuote, no semi, LF) via pnpm format; editorconfig + .vscode/settings.json enforce LF
check:ui — pnpm check:ui = tsc --noEmit for the ui package; the authority over stale editor diagnostics
test:arch — node scripts/check-arch.cjs [--matrix] [--why=<a -> b>]; runs in CI (pages.yml) before build

## INVARIANTS
SmithScript never uses eval/Function; step cap MAX_STEPS=20,000,000
UI strings English; dark theme only
mobile layout = max-md: classes only (md and up must not change); touch has no hover, so hover-only controls need a max-md fallback
phone crosshair (ChartCanvas isPhone(): narrow + coarse pointer) — shows on 500 ms hold, stays after release, drag moves it, tap hides it
dist emits no sourcemaps
SW never precaches anything outside its own PRECACHE list

## TESTING
pnpm test — full gate: check:ui, test:arch (cycles, module edges, AGENTS.md path drift), test:adapters, test:lang, test:store, test:geometry, test:examples, test:mcp, test:sync, format:check
focused — touch components/drawing/geometry.ts → test:geometry; touch data-adapters → test:adapters; smithscript-lang or docs/*.ops → test:lang then test:examples; src/data/datasetStore or bars/barRepo → test:store; scripts/mcp-* or ui/mcp → test:mcp; ui/syncHub.ts → node scripts/gen-sync-hub.mjs, then test:sync (runs the generated scripts/sync-hub.cjs); any import move → test:arch + check:ui
after moving or renaming a file — grep the old path in packages/*/AGENTS.md and docs/; test:arch fails on stale src/... paths
new ui folder — add it to docs/architecture/modules.json with its allow list, else test:arch reports an unknown module edge
# known debt — packages/barsmith-ui/src/App.tsx (~1550 lines) holds ChartApp and ChartStage; moving ChartStage to its own file needs its 45 props grouped first, never split by line count

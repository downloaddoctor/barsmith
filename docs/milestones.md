# Barsmith Implementation Milestones

Milestone 0 — Offline PWA shell + hello world (DONE)
Acceptance:

- pnpm install && pnpm dev opens a local page
- pnpm build produces static dist/
- Page registers Service Worker and precaches shell
- Minimal WebGL2 renderer draws grid + sample OHLC bars
- SmithScript "hello world" compiles and runs in the VM worker, prints to console panel
- Airplane-mode reload works (100% offline after first visit)

Milestone 1 — Chart engine rendering core (IN PROGRESS)
Acceptance:

- Done: candlestick/hollow/bar/line with virtualized viewport
- Done: multi-timeframe axis scaling; linear, log and percent price modes (bottom-bar toggle)
- Done: benchmark harness (open http://localhost:5173/?bars=100000&bench=1; auto-pans 5s, shows avg fps / p95 / max ms in an overlay, console and window.__opbench)
- Done (dev build, automated Chrome, 100k candles auto-pan bench, ?bars=100000&bench=1): WebGL2 avg 59 fps (p95 16.7 ms, max 49.9 ms); Canvas2D (?renderer=canvas2d forces the fallback) avg 57 fps (p95 17.3 ms, max 53.6 ms); 1M bars on WebGL2 ~14-26 fps. Remaining: record on a mid-tier laptop with a production build
- Done: Canvas2D fallback and WebGL2 path both benchmarked (see above; ?renderer=canvas2d forces the fallback)
- Chart types limited to candles, hollow candles, bars and line (Renko, Kagi, Point and Figure, Heikin-Ashi, area, baseline, columns removed)
- Done: replay keeps at least 21% bottom price margin (App.tsx, applied through setViewportPadding)
- Done: manual visual/interactive verification (cross marker, replay margin, snapshot rings, import/export, OPFS, Esc handling, chart-type menu)

Milestone 2 — SmithScript language v1 (DONE)
Acceptance:

- Lexer/parser/typechecker/compiler/VM fully implemented (done: Pine-style bar-by-bar model, var/:=, ternary, barstate.\*, live option)
- Arrays, loops, conditionals, built-in ta.\* namespace (done: sma/ema/rma/rsi/highest/lowest/stdev/change/crossover/crossunder; done: atr, tr, bbands, macd, cum, sum, wma, highestbars, lowestbars, barssince)
- Sandbox caps execution steps (MAX_STEPS 20M); deterministic results (done)
- 20 standard indicator scripts ported (done: docs/examples, verified by pnpm test:examples)
- Done: if/for as expressions (IfExpr/ForExpr)
- Done: plot line width
- Done: editable input.int/input.float values (INPUT op, RunResult.inputs, inputs panel)
- Done: named call args, hex colors, color.new, more color.* constants
- Done: input.bool and Pine input forms, typed var qualifier
- Done: tuple destructuring (ta.macd, ta.bbands), ta.linreg
- Done: plot handles, display=, dynamic plot colors, runtime color.new, color._/display._ constants
- Done: fill() with dynamic color and display=
- Done: string vars, plot handles, fill(), display.\*, input.color/string, plot offset
- Done: UDT objects, array.\* builtins, dynamic plot offset, plot.style_circles/cross rendering
- Done: plot.style_cross draws a plus (equal pixel thickness per axis in WebGL, rect bars in Canvas2D)
- Done: live and replay keep separate VM snapshot rings in the SmithScript worker (liveRing, replayRing), so leaving replay resumes from the live snapshot and re-runs only the bars after it
- Done: alertcondition (RunResult.alerts, chart markers)
- Done: plotshape/plotchar markers
- Done: plot.style_histogram/columns rendering (no sub-pane yet)
- Done: plot.style_stepline rendering
- Done: plot.style_area (canvas2d fill)
- Done: indicator(overlay=) flag plumbed to store (RunResult.overlay)
- Done: sub-pane for indicator(overlay=false) (SVG, shared time axis)
- Done: sub-pane price axis (nice ticks), grid, hlines and fills inside SubPane
- Done: bgcolors in sub-pane (overlay=false)
- Done: shapes in sub-pane (pinned to pane top/bottom)
- Done: strategy report panel (equity curve, drawdown, win rate, profit factor, trade list)
- Done: strategy.exit(id, from_entry, stop=, limit=) with gap-aware fills
- Done: strategy() commission_value (percent per side) and slippage (price units), per-trade Sharpe/Sortino and fees in the strategy report
- Done: resting limit/stop entries (strategy.entry(id, dir, qty, limit=, stop=), gap-aware fills, pending until traded through; docs/tests/75)
- Done: partial fills (strategy(volume_limit_pct=): an entry fills at most that percent of each bar's volume, the remainder stays pending and averages into the position; docs/tests/76, scripts/partial-check.cjs)
- Done: grid sweep with holdout and walk-forward (barsmith-backtester experiments.ts, scripts/sweep.cjs)

Milestone 3 — IDE experience (DONE)
Acceptance:
(done: script version history in IndexedDB with History dropdown; done: inline errors (gutter marker, line highlight, error bar; dependency-free editor); autocomplete popup; done: completions include the script's own variables/fns; remaining: optional Monaco swap dropped; syntax colouring intentionally dropped)

- Done: autocomplete, inline errors, console (Monaco dropped; dependency-free editor)
- Done: script version history in IndexedDB

Milestone 4 — Backtester (DONE)
Acceptance:

- Done: event-driven fill model with slippage/commission/partial fills (volume_limit_pct)
- Done: equity curve, drawdown, Sharpe, Sortino, win rate, trade list (StrategyPanel + headless computeMetrics)
- Done: walk-forward + grid and seeded random search (sweep/walkForward, --samples/--seed in scripts/sweep.cjs)
- Done: sweeps run in a Web Worker pool (navigator.hardwareConcurrency, capped at 8) with a UI optimizer panel (Strategy panel Optimizer tab: train/holdout or walk-forward, grid or seeded random, Apply best inputs)
- Done: per-trade chart replay (Strategy report: click a trade to jump to it, Replay button starts paused replay just before entry)

Milestone 5 — Data layer (DONE)
Acceptance:

- Done: CSV/JSON parsers and export in barsmith-data-adapters (time as epoch s/ms or date string, header aliases, sorting, duplicate timestamps replaced; pnpm test:adapters)
- Done: import dialog (TopBar + button, components/ImportDialog.tsx) and export (TopBar chevron button, CSV or JSON)
- Done: OPFS dataset storage with IndexedDB fallback (src/datasetStore.ts); the last import is restored on load and wins over the bundled BTC file
- Dropped: Parquet/SQLite import and Parquet export (no real need; CSV/JSON cover it)
- Done: gap detection (detectGaps in data-adapters, reported in the import dialog)
- Done: import modes replace / append newer / merge by timestamp (mergeBars, shown in the import dialog when data is already loaded)
- Done: multiple named datasets (datasetStore index + active name, symbol chip dropdown to switch/delete); export uses a CSV/JSON dropdown menu

Milestone 6 — AI-native runtime
Acceptance:

- WebLLM/wllama runs fully in-browser with WebGPU/WASM fallback
- NL-to-SmithScript, explain, debug, chart Q&A, strategy co-pilot, drawing automation
- Local Ollama optional escape hatch with clear banner

Milestone 7 — Polish & accessibility (DONE)
Acceptance:

- Done: focus trap for every aria-modal dialog with focus restore (src/a11y.ts), aria-label filled from title on icon-only buttons and inputs, visible :focus-visible ring, prefers-reduced-motion, Esc closes dropdown menus
- Done: RTL plumbing (html lang/dir from ?lang= / ?dir=rtl; TopBar uses logical start/end utilities)
- Done: arrow/Home/End navigation inside open dropdown menus (a11y.ts), logical start/end utilities in most components
- Done: physical left/right/translate review (remaining ones are chart-plot geometry: price axis, time axis, centred overlays; the chart stays LTR by design)
- Dropped: translated strings (i18n catalogue) and language switch (not needed; UI stays English)
- Done: manifest scope/maskable icon, theme-color, description and color-scheme meta
- Dropped: Lighthouse PWA audit (not needed)

Milestone 8 — Release hardening
Acceptance:

- Full offline verification via airplane mode
- Rendering benchmark report on mid-tier laptop
- Done: 20 example .ops scripts (82 pass test:examples), EBNF doc (docs/smithscript-grammar.ebnf), MIT LICENSE, demo dataset (public/data/btcusd-1m.json, precached by sw.js)
- Clean-room compliance checklist: written in docs/clean-room.md (code and network items verified; dataset licence, branding, airplane-mode and laptop benchmark items still open)

Milestone 9 — MCP agent harness (phase 2 DONE; untested with a real MCP client)
Goal: let any AI agent run experiments and research stock targets through Barsmith tools.
Acceptance:

- Done (phase 1): headless engine in barsmith-backtester (runBacktest, computeMetrics) plus CLI scripts/backtest.cjs emitting JSON (pnpm bt:build, then pnpm backtest <file.ops> --data=... --input=k=v)
- Done: data tools datasets, use_dataset, dataset_info, get_bars (fields/limit), summarize (bucketed OHLCV + stats) on the app's own data
- Done: experiment tools sweep (optimizer worker pool), walk_forward, monte_carlo (seeded), run_backtest, final_holdout; fixed 70/30 split, tuning tools only see the train part, holdout scored once per dataset+timeframe+script
- Done: experiment log save_experiment, list_experiments, get_experiment, compare_experiments (IndexedDB)
- Done: chart feedback tools render_chart (real canvas screenshot) and annotate (hline/vline/marker drawn on the live chart)
- Done: stdio MCP relay (scripts/mcp-server.cjs, schemas in mcp-schemas.cjs; no logic or data) forwarding every tool call to the open app (src/mcpTools.ts runs all tools on the app's own data; compact tools dataset_info/get_bars/summarize/paged trades/top-N sweep; real canvas screenshot for render_chart; experiments and holdout log in IndexedDB; pnpm test:mcp, pnpm mcp:call); bridge: scripts/mcp-bridge.cjs HTTP/SSE on 127.0.0.1 with token + Origin check; the app opts in with ?mcp=<port>.<token> (src/mcpBridge.ts); no app connected = clear "open the app" error
- Done: safety rails (default seed 1, strategies must set commission_value and slippage, deterministic results, holdout refused on second use)

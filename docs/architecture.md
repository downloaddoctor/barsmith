# Barsmith Architecture

# Historical design sketch (aspirational). Current architecture — docs/architecture/overview.md; actual tree — docs/architecture/directory-structure.md; live rules — docs/architecture/modules.json.

## Boundaries

Everything runs inside the browser tab. There is no backend. All persistence uses IndexedDB, OPFS, and Cache Storage. The Service Worker makes the product offline-first.

## Textual diagram

[BROWSER TAB]
|
+-- [UI layer] barsmith-ui (React/Svelte + Zustand)
| |-- chart components, IDE (local Monaco), backtest reports, AI panels
| |-- talks to workers through typed MessagePort channels
|
+-- [Web Worker pool]
| |
| +-- Render worker (OffscreenCanvas, WebGL2)
| | virtualized viewport, batched draw calls, rAF scheduling
| |
| +-- SmithScript VM worker
| | lexer -> parser -> AST -> type-check -> bytecode -> stack VM
| | sandboxed, no eval, step-count capped
| |
| +-- Backtester workers
| | event-driven fills, slippage/commission; pool for optimization
| |
| +-- AI inference worker
| | WebLLM/wllama WASM/WebGPU, token streaming to UI
| |
| +-- Data worker
| CSV/JSON/Parquet/SQLite WASM adapters -> OPFS/IndexedDB
|
+-- [Persistence]
| |-- IndexedDB (Dexie): drawings, script versions, state, reports
| |-- OPFS: multi-GB datasets, model blobs, sqlite-vss embeddings index
| |-- Cache Storage: PWA precache (app shell, WASM, fonts, demo data)
|
+-- [WASM]
|-- SQLite WASM / DuckDB-WASM
|-- llama.cpp WASM (wllama) fallback model
|-- Parquet reader (hyparquet)
|-- syntax highlighter

[SERVICE WORKER]
|-- precache: shell + all assets + WASM + icons + demo dataset
|-- runtime cache for user-imported files served from local FS
|-- navigation fallback to index.html for offline reloads

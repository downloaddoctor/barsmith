# Barsmith monorepo layout (build-time)

# Historical design sketch (aspirational). Actual tree — docs/architecture/directory-structure.md.

barsmith/
├─ package.json # private root, workspace scripts
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ .gitignore
├─ README.md
├─ docs/
│ ├─ architecture.md
│ ├─ smithscript-grammar.ebnf
│ ├─ file-tree.md
│ └─ milestones.md
├─ packages/
│ ├─ barsmith-chart-engine/
│ │ ├─ package.json
│ │ ├─ tsconfig.json
│ │ └─ src/
│ │ ├─ index.ts
│ │ ├─ engine.ts
│ │ ├─ webgl/
│ │ │ ├─ renderer.ts
│ │ │ ├─ shaders.ts
│ │ │ └─ buffers.ts
│ │ ├─ canvas2d/renderer.ts
│ │ ├─ viewport.ts
│ │ └─ scale/
│ ├─ smithscript-lang/
│ │ ├─ package.json
│ │ ├─ tsconfig.json
│ │ └─ src/
│ │ ├─ index.ts
│ │ ├─ lexer.ts
│ │ ├─ parser.ts
│ │ ├─ ast.ts
│ │ ├─ typechecker.ts
│ │ ├─ compiler.ts
│ │ ├─ vm.ts
│ │ └─ stdlib/
│ ├─ barsmith-backtester/
│ │ └─ src/
│ ├─ barsmith-data-adapters/
│ │ └─ src/
│ ├─ barsmith-ai-runtime/
│ │ └─ src/
│ ├─ barsmith-ui/
│ │ ├─ package.json
│ │ ├─ index.html
│ │ ├─ tsconfig.json
│ │ ├─ vite.config.ts
│ │ ├─ public/
│ │ │ ├─ manifest.webmanifest
│ │ │ └─ icons/
│ │ └─ src/
│ │ ├─ main.ts
│ │ ├─ App.tsx
│ │ ├─ state/store.ts
│ │ └─ ...
│ └─ barsmith-pwa/
│ ├─ package.json
│ └─ src/
│ ├─ sw.ts
│ └─ register.ts

# Static dist/ output (what gets deployed)

dist/
├─ index.html
├─ manifest.webmanifest
├─ sw.js
├─ icons/
│ ├─ icon-192.png
│ └─ icon-512.png
├─ assets/
│ ├─ index-<hash>.js
│ ├─ index-<hash>.css
│ ├─ wasm/
│ │ ├─ sqlite.wasm
│ │ ├─ duckdb.wasm
│ │ ├─ llama-q4.wasm
│ │ └─ ...
│ ├─ models/
│ │ └─ qwen-1.5b-q4/
│ └─ datasets/
│ └─ demo.csv

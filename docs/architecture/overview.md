# Barsmith architecture overview

Barsmith is a browser-only charting app (pnpm monorepo). There is no backend: persistence is IndexedDB, OPFS and localStorage behind `src/data/`, and the service worker (`packages/barsmith-ui/public/sw.js`) makes it offline-first.

## Packages

| Package                               | Role                                                  | Imports                          |
| ------------------------------------- | ----------------------------------------------------- | -------------------------------- |
| `smithscript-lang`                    | lexer, parser, typechecker, compiler, VM              | nothing                          |
| `barsmith-data-adapters`              | providers, market layer, parsers, merge and gap tools | nothing                          |
| `barsmith-chart-engine`               | WebGL2/Canvas2D renderer, viewport math               | data-adapters (types only)       |
| `barsmith-backtester`                 | headless backtester                                   | smithscript-lang (relative path) |
| `barsmith-ui`                         | React app shell and all UI logic                      | all of the above                 |
| `barsmith-ai-runtime`, `barsmith-pwa` | placeholders                                          | none                             |

Cross-package imports are relative on purpose: `pnpm bt:build` and `pnpm test:lang` compile without tsconfig paths.

## UI layering (barsmith-ui/src)

data < state < theme < (chart, bars, script, alerts, trading, workspace, mcp, dev) < sync < components < app

Logic folders never import `components/`. Toasts from logic go through the window event `PRICE_EVENT` (`alerts/toastEvents.ts`), rendered by `components/AlertToasts.tsx`.

## Rules and checks

| What                                 | Where                                             |
| ------------------------------------ | ------------------------------------------------- |
| Allowed module edges                 | `docs/architecture/modules.json`                  |
| Cycle and boundary check             | `pnpm test:arch` (`scripts/check-arch.cjs`)       |
| Doc drift check (paths in AGENTS.md) | `scripts/check-docs.cjs`, run by `pnpm test:arch` |
| Typecheck                            | `pnpm check:ui`                                   |

Type-only imports and lazy `import()` edges are ignored by the architecture check.

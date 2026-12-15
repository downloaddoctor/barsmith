# Module dependencies

Source of truth: `docs/architecture/modules.json` (module -> allowed dependencies). Checked by `pnpm test:arch`. Inspect live edges with `node scripts/check-arch.cjs --matrix` and `--why=<a -> b>`.

Module ids: package name without the `barsmith-` prefix; for the ui package `ui/<folder>`, `ui/app` for root files.

## Layers (low to high)

| Layer     | Modules                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------- |
| 0 leaves  | smithscript-lang, data-adapters                                                                         |
| 1         | chart-engine (data-adapters), backtester (smithscript-lang)                                             |
| 2 ui base | ui/data                                                                                                 |
| 3         | ui/state                                                                                                |
| 4         | ui/theme, ui/workers, ui/chart, ui/bars, ui/script, ui/alerts, ui/trading, ui/workspace, ui/mcp, ui/dev |
| 5         | ui/sync                                                                                                 |
| 6         | ui/components                                                                                           |
| 7         | ui/app                                                                                                  |

## Allowed edges

| Module        | May import                                                                      |
| ------------- | ------------------------------------------------------------------------------- |
| ui/data       | data-adapters                                                                   |
| ui/state      | ui/data                                                                         |
| ui/theme      | ui/data, ui/state                                                               |
| ui/workers    | backtester, smithscript-lang                                                    |
| ui/chart      | chart-engine, ui/data, ui/state                                                 |
| ui/bars       | data-adapters, ui/data                                                          |
| ui/script     | backtester, data-adapters, smithscript-lang, ui/chart, ui/state, ui/workers     |
| ui/alerts     | chart-engine, data-adapters, ui/state                                           |
| ui/trading    | data-adapters, ui/alerts, ui/data                                               |
| ui/workspace  | data-adapters, ui/data                                                          |
| ui/mcp        | backtester, chart-engine, data-adapters, ui/data, ui/script, ui/state           |
| ui/sync       | data-adapters, ui/chart, ui/data, ui/script, ui/state, ui/trading, ui/workspace |
| ui/dev        | data-adapters, ui/bars, ui/data                                                 |
| ui/components | everything except ui/app and ui/workers                                         |
| ui/app        | everything except ui/theme and ui/workers                                       |

## Seams that avoid back-edges

| Seam                                                                       | Purpose                                                        |
| -------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `data/lab.ts` LAB flag                                                     | chart, sync, bars read it without importing dev                |
| `bootstrap(prepare?)` in `bars/remoteData.ts`                              | App passes `startTestLab`, so bars does not import dev         |
| `alerts/toastEvents.ts` PRICE_EVENT                                        | logic raises toasts, components render them                    |
| `state/chartId.ts`, `drawingStyle.ts`, `scriptHistory.ts`, `themeStyle.ts` | shared by state and logic, so state imports nothing above data |

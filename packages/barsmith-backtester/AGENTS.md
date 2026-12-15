# barsmith-backtester — agent guide

## PROJECT
headless backtester (no UI/DOM); imports smithscript-lang by relative path
parent guide — ../../AGENTS.md (commands, invariants, dependency rules); boundaries — ../../docs/architecture/modules.json

## MODULES
 barsmith-backtester/ — headless backtester (no UI/DOM): metrics.ts computeMetrics(trades) → Metrics; run.ts runBacktest(source, SeriesData, {inputs}) → JSON BacktestResult; experiments.ts sweep/walkForward (opts.samples + opts.seed = seeded random search over the grid; scripts/sweep.cjs --samples=N --seed=S); imports ../../smithscript-lang/src by relative path (not a workspace dep yet); index.ts exports

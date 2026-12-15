# Directory structure

```
packages/
  smithscript-lang/        lexer, parser, typechecker, compiler, VM
  barsmith-data-adapters/  providers, market layer, parsers
  barsmith-chart-engine/   WebGL2/Canvas2D renderer, viewport math
  barsmith-backtester/     headless backtester
  barsmith-ui/
    public/                sw.js, manifest, icons
    src/
      App.tsx main.tsx a11y.ts styles.css toasts.css   app root (module ui/app)
      alerts/      bgAlerts notify priceAlertMeta priceAlerts toastEvents watchAlerts
      bars/        barColumns barRepo barWindow demoData intervals remoteData timezones
      chart/       altPlot crosshairSnap crosshairStore indicatorScripts layoutManager overlayCache overlayRuns replayFeed useKeyboardPan useReplayClock viewportMath
      components/  React components and component-only hooks (lazyPanels, iconData generated)
      data/        persistence layer: local kv events react datasetStore storage hydration, lab flag (lab.ts)
      dev/         testLab (?demo=true), prof (?bench=1)
      mcp/         mcpBridge mcpLog mcpTools
      script/      completions editorKeys indicators navSources optimizerPool scriptDiagnostics scriptIndicatorOverlays scriptMerge scriptMergePartial scriptTransfer strategyStats
      state/       store types persist, chartId drawingStyle scriptHistory themeStyle
      sync/        liveSync sync syncModel syncSections templateTransfer
      theme/       themeReveal
      trading/     accountData format ltp orders ordersStore paperEngine positions splits tradeSettings tradeToasts trading tradingLayer xlsxLite
      workers/     smithscript.worker optimizer.worker optimizerTypes
      workspace/   journalStore notesStore watchlistStore
scripts/           check-arch, check-docs, check-*, mcp-*, backtest, sweep, gen-*, inject-sw-assets
docs/architecture/ modules.json and these documents
```

Module ids used by `modules.json`: package name without the `barsmith-` prefix; for the ui package `ui/<folder>`, `ui/app` for root files.

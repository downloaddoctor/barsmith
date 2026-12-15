# barsmith-chart-engine — agent guide

## PROJECT
WebGL2/Canvas2D renderer + viewport math + chart types; imports data-adapters (types only)
parent guide — ../../AGENTS.md (commands, invariants, dependency rules); boundaries — ../../docs/architecture/modules.json

## ENTRY-POINTS
packages/barsmith-chart-engine/src/index.ts — exports ChartRenderer, viewport helpers, axis helpers

## MODULES
barsmith-chart-engine/
 scale.ts — Bar (OHLCV); ChartType (candles/hollow/bar/line only; App.tsx displayBars = bars); Timeframe; priceRange; priceRangeIn (BLOCK=64 min/max summaries for windows >=256 bars, blockSummary reuses the unchanged prefix); aggregateBars; aggregateTail (re-aggregates only the tail bucket; App.tsx aggCacheRef); OverlaySpec.points = PointCols {time,value,length} (Float64 columns); decimatePoints returns PointCols; visibleWindow; fractionPrice; createProjection; markerRadius (shared marker px sizing); DOT_STYLES/BAR_STYLES/DIRECTIONAL_MARKER_STYLES (shared overlay-style Sets used by both renderers + markerStackOffset); niceStep; formatTime/formatAxisTime/formatPrice
 viewport.ts — Viewport; defaultViewport (auto-fit = last 200 bars); viewportForWindow (price range via scale.ts priceRangeIn, no slice; bottom padding may reach price 0, floor is 0 not 0.01); panViewport; panPriceViewport and zoomPriceViewport never let bottom go below 0 (App.tsx priceShift pan clamps the same); zoomViewport
 webgl/renderer.ts — WebGL2; candles/wicks drawn instanced (VS_C, InstCache persistent buffer, uniform pan; hollow/line use CPU path; coarse (below ~1.6px bar spacing) draws up/down coloured wicks only for every non-line type, canvas2d one per pixel column); F32Buf reusable vertex writers, drawBatch accepts number[] | F32Buf; price grid + optional volume pane (bottom 15%; drawn only when RenderOptions.showVolume, which ChartCanvas sets from a visible 'volume' entry in store.indicators — no volume by default, added via the Indicators menu; same in canvas2d) + candle/wick/line/area/hollow/bar; accepts grid ticks (x/y); PER-BATCH SIGNATURE CACHE (batches Map: key lines/volume/tris/strip/ov:<id>; baseSig = type|mode|size|viewport|barCount|lastBar|bg|grid|hide flags|gridCount; a batch whose sig matches the previous frame is neither rebuilt nor re-uploaded: each batch owns its own STATIC_DRAW GPU buffer (CachedBatch.buf), no CPU copy kept, dropBatch deletes it); overlay batches evicted when they vanish; overlay lines (not dots/bars/stepline) are min/max decimated per pixel column via scale.ts decimatePoints (canvas2d too) and the overlay points hash is strided (<=64 samples + last); dot/bar marker styles resolved via scale.ts DOT_STYLES/BAR_STYLES; drawBatch(key,sig,mode,build) is the single upload+draw path
 canvas2d/renderer.ts — fallback renderer, same render(bars, viewport, options) API; dot/bar marker styles resolved via scale.ts DOT_STYLES/BAR_STYLES
 engine.ts — ChartRenderer prefers WebGL2, falls back to Canvas2D (?renderer=canvas2d forces the fallback); exposes backend ('webgl2' | 'canvas2d') for diagnostics

## SCHEMA
Bar { time:number, open, high, low, close, volume?:number } — time is seconds since epoch

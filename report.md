# Indicator workers: options report

## Summary

| Question          | Answer                                                       |
| ----------------- | ------------------------------------------------------------ |
| Recommendation    | Keep the current anchor, then measure before building more   |
| Already committed | Wall-clock anchor and per-session snapshot rings (`4f4c52e`) |
| Not proven        | That snapshots actually hit in the browser                   |

## Why workers are used

| Reason         | Meaning here                                              |
| -------------- | --------------------------------------------------------- |
| Responsiveness | Indicator math does not block panning, zooming or drawing |
| Parallelism    | Separate workers can use separate CPU cores               |
| Isolation      | A running script can be stopped by terminating its worker |

## Current design

```mermaid
flowchart LR
  UI["Main thread\nowns bars"] -->|"6 columns x N\nper tick"| W["SmithScript worker"]
  W -->|"full series"| UI
  W --- R["Resume rings\nLRU of 16"]
```

- The session key is source, inputs, syminfo and the wall-clock time of the first bar.
- Snapshots are index aligned: TA state, series, draws, shapes, alerts, trades and `bar_index` count from the window's first bar.
- `App.tsx` keeps the window start per symbol and interval; `barRepo.openWindow` reloads stored bars back to it, capped at about 2x the normal count.
- Pan back prepends bars, which shifts every index and forces one full run.

## Measurements

| Item                             | Value                                             |
| -------------------------------- | ------------------------------------------------- |
| EMA run per symbol switch        | 5 to 18 ms                                        |
| First cold run                   | 72 ms                                             |
| Data sent per tick at 3,000 bars | about 144 KB (more if buffers are over-allocated) |
| Bars after six switches          | ETH 3,003, BTC 3,005 (no per-switch growth)       |

A warm full run may also take about 10 ms, so these timings do not prove a snapshot hit.

## Options

| Option                      | What changes                                                           | Gain                                  | Cost and risk                                                   |
| --------------------------- | ---------------------------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------- |
| Keep the anchor             | Nothing                                                                | Built and small                       | A long absence grows the window until the cap forces a full run |
| Worker keeps the series     | `init(columns)`, `tick(lastBar)`, `append(bars)`                       | Stops resending all columns each tick | Needs a prefix check and a stateless fallback                   |
| A: worker reads OPFS        | Worker loads bars from a fixed origin; main sends key, tick and append | Snapshots survive revisits            | Cross-thread locking, index shifting, time matching             |
| B: rebase at a cap          | Restart the origin at about 2x the window; used with A                 | Bounds memory and run length          | One full run at each rebase                                     |
| C: one data owner per chart | A single place holds each chart's bars                                 | Simpler consistency                   | Large refactor                                                  |
| D: tail-only replies        | Worker returns only changed values                                     | Less series and colour-run rebuilding | Main thread must merge correctly                                |

## What option A would need

- Slice output to the window the main thread shows.
- Shift bar indexes of draws, shapes, alerts, background colors and trades, and drop those below 0.
- Set `firstTime`, because `App.tsx` drops results whose first time is not on the chart.
- Match bars on real time (`rt`), since gap closing shifts chart times.
- Lock storage across threads, for example with `navigator.locks`: `serialized()` in `datasetStore.ts` only queues within one thread.
- Verify the draw field names, which are unchecked.

## OPFS feasibility

| Check                                                         | Result                             |
| ------------------------------------------------------------- | ---------------------------------- |
| `navigator.storage.getDirectory()` in a worker                | Works, saw the app's dataset files |
| Sync access handles                                           | Work                               |
| `datasetStore.ts` uses `window`, `document` or `localStorage` | No                                 |
| Importing `datasetStore.ts` in a module worker                | Not confirmed                      |
| Production bundle                                             | Not checked                        |
| Cross-origin isolation in dev                                 | Off, so columns are copied         |

## Recommended order

1. Add a temporary worker log: hit or miss, resumed bar index and run time.
2. Measure symbol switch, interval switch, pan back, live ticks and a long absence.
3. Decide from the results:

| Result                         | Action                             |
| ------------------------------ | ---------------------------------- |
| Hits work and ticks are cheap  | Keep the anchor and remove the log |
| Per-tick transfer is costly    | Worker keeps the series            |
| Misses after long absence hurt | A with B                           |
| Replies are the bottleneck     | D                                  |

# Execution lifecycle

| Phase          | Where                         | What happens                                                                                                                                                          |
| -------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 load         | `index.html`, `main.tsx`      | first paint, optional service worker registration (production only); restores drawing templates and drawings, installs a11y and live sync                             |
| 2 render root  | `main.tsx`                    | `App` inside `components/ErrorBoundary.tsx`; `TestLabPanel` only with `?demo=true` (`data/lab.ts` LAB)                                                                |
| 3 bootstrap    | `App.tsx` effect              | `bootstrap(startTestLab)` resolves a dataset; the splash (`components/Splash.tsx`) covers the app until ready                                                         |
| 4 initial sync | `App.tsx`                     | `syncRemote()` appends candles newer than the stored last one                                                                                                         |
| 5 live         | `App.tsx`                     | `liveFeed(remote)` stream or polling; every reconnect runs `syncRemote`; a 60 s reconcile runs while ticks flow                                                       |
| 6 workers      | on demand                     | `smithscript.worker` per visible script indicator and for the console; `optimizer.worker` pool via `script/optimizerPool.ts`; alert worker in `alerts/watchAlerts.ts` |
| 7 interaction  | components                    | pan, zoom, drawings, replay, trading write to `state/store.ts`; persistence effects write through `data/`                                                             |
| 8 shutdown     | `data/local.ts`, `data/kv.ts` | pending writes flush on pagehide, beforeunload, hidden                                                                                                                |
| 9 updates      | `main.tsx`, `sw.js`           | a new service worker takes over and the page reloads once                                                                                                             |

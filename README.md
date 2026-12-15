# Barsmith

Offline-first, browser-only charting platform with SmithScript.

- `pnpm install`
- `pnpm dev` — local development
- `pnpm build` — static `dist/` deployable to any static host

See `docs/` for architecture, grammar, and milestones.

## Data

No market data is bundled. The app starts empty; import your own CSV or JSON from the top bar, or download data through a provider in the Data dialog. Imported data stays on your device (OPFS/IndexedDB) and is your responsibility to use within its provider's terms. The MIT license covers the code only.

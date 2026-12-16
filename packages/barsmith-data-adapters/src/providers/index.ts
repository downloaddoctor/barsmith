import { binance } from './binance'
import { yahoo } from './yahoo'
import { upstox } from './upstox'
import { navia } from './navia'
import type { DataProvider } from './types'

export type {
  DataProvider,
  FetchRange,
  LiveStream,
  LiveUpdate,
  ProviderSymbol,
  Quote
} from './types'
export { applyUpdate } from './live'

// Add new open sources here; the import dialog lists whatever is registered. Keep binance first: startup uses it.
export const PROVIDERS: DataProvider[] = [binance, yahoo, upstox, navia]

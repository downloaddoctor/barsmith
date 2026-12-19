export type { Bar, ParseResult } from './types'
export { parseCsv } from './csv'
export { parseJson } from './json'
export { toCsv, toJson } from './export'
export { toSeconds } from './normalize'
export { detectGaps, closeGaps, createGapCloser } from './gaps'
export { mergeBars } from './merge'
export { BoundedMap } from './boundedMap'
export {
  instrumentId,
  parseInstrument,
  instrumentLabel,
  instrumentKey,
  DEFAULT_TICK_SIZE
} from './instrument'
export type { Instrument } from './instrument'
export { normalizeExchange, cleanTicker } from './exchange'
export { market } from './market'
export { registerBroker, listBrokers, getBroker } from './brokers'
export { guarded, breakerOpen, resetBreaker, ProviderUnavailableError } from './reliability'
export type { Policy } from './reliability'
export type { BrokerAdapter } from './brokers'
export type { SearchHit } from './market'
export {
  registerProvider,
  unregisterProvider,
  listProviders,
  getProvider,
  applyUpdate
} from './providers'
export type { LiveStream, LiveUpdate } from './providers'
export {
  naviaCall,
  naviaSendOtp,
  naviaLogin,
  naviaLogout,
  naviaSetApiKey,
  naviaPlaceOrder,
  naviaOrderMargin,
  naviaCheckLogin,
  naviaUserInfo,
  naviaHoldings,
  naviaOrderBook,
  naviaPositionBook,
  naviaTradeBook,
  naviaLimits,
  naviaActivityOrderBook,
  naviaLastOrderStatus,
  naviaLastAmoOrderStatus,
  naviaOrderHistory,
  naviaSecurityInfo,
  naviaMtfBasket,
  naviaAccount,
  naviaName,
  naviaPositions,
  naviaFunds,
  naviaModifyOrder,
  naviaCancelOrder,
  naviaConvertProduct,
  naviaWatchlists,
  naviaWatchlistSymbols,
  naviaCreateWatchlist,
  naviaDeleteWatchlist,
  naviaAddWatchlistSymbol,
  naviaDeleteWatchlistSymbol
} from './providers/navia'
export type {
  NaviaOrder,
  NaviaAccount,
  NaviaOrderRef,
  NaviaModifyOrder,
  NaviaConversion,
  NaviaPosition,
  NaviaFunds
} from './providers/navia'
export {
  upstoxCall,
  upstoxFunds,
  upstoxConnect,
  upstoxCaps,
  upstoxLoginUrl,
  upstoxPlaceOrder,
  upstoxModifyOrder,
  upstoxCancelOrder
} from './providers/upstox'
export type { UpstoxEndpoint, UpstoxOrder, UpstoxOrderChange } from './providers/upstox'
export {
  registerApi,
  getApi,
  apiFetch,
  apiCall,
  apiJson,
  onSessionExpired,
  setCredential,
  hasCredential,
  getCredential,
  getAllCredentials,
  replaceCredentials,
  listApis,
  onCredentialChange,
  disconnectApi,
  checkProxy,
  onProxyStatus,
  proxyLost,
  wsTarget
} from './api'
export type {
  ProviderApi,
  ApiAuth,
  ApiEndpoint,
  ApiOptions,
  CallArgs,
  ConnectField,
  ConnectStep
} from './api'
export type { DataProvider, FetchRange, ProviderSymbol, Quote } from './providers'
export type { ImportMode } from './merge'
export type { GapReport } from './gaps'

import { parseCsv } from './csv'
import { parseJson } from './json'
import type { ParseResult } from './types'

export function parseByName(name: string, text: string): ParseResult {
  return /\.json$/i.test(name) || /^\s*[[{]/.test(text) ? parseJson(text) : parseCsv(text)
}

import type { LiveRow, Ticket, BrokerMargin } from './trading'

/** What the trading layer needs from one broker; trading.ts, the order panel and the chart read this registry and never name a broker. */
export interface BrokerTrader {
  // same id as the BrokerAdapter and the chart symbol prefix ('upstox:...')
  id: string
  // Indian exchange instruments: INR, tick floor and exchange order limits apply
  indian: boolean
  // the broker's own key of a chart symbol, null when it cannot trade it
  key(sym: string): string | null
  // margin, available margin and charges for a ticket; null when it cannot be asked
  margin(t: Ticket, ltp: number): Promise<BrokerMargin | null>
  // sends the order (its own pre-checks included); throws on rejection
  place(t: Ticket, ltp: number): Promise<void>
  // working orders and positions shown under the ticket, for brokers that list them there
  rows?(key: string): Promise<LiveRow[]>
}

const byId = new Map<string, BrokerTrader>()

/** Adds a trader, or replaces the one with the same id. */
export function registerTrader(t: BrokerTrader): void {
  byId.set(t.id, t)
}

export const getTrader = (id: string | null | undefined): BrokerTrader | undefined =>
  id ? byId.get(id) : undefined

/** The trader whose id prefixes this chart symbol. */
export const traderOfSym = (sym: string): BrokerTrader | undefined =>
  getTrader(sym.slice(0, Math.max(0, sym.indexOf(':'))))

/** True for symbols of a broker that trades Indian exchanges. */
export const isIndianSym = (sym: string): boolean => traderOfSym(sym)?.indian ?? false

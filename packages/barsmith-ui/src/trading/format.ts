import { instrumentLabel } from '@barsmith/data-adapters'

// Display helpers for money and symbols, shared by the trading data (accountTypes.ts) and the trade cards.
export const ccyOf = (sym: string) =>
  sym.startsWith('upstox:') || sym.startsWith('navia:') || /\.(NS|BO)$/.test(sym) ? 'INR' : 'USD'
export const amount = (n: number) =>
  Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Fixed decimals (2 by default). */
export const fixed = (n: number, d = 2): string => n.toFixed(d)
/** Fixed decimals with a leading + for zero and above. */
export const signed = (n: number, d = 2): string => (n >= 0 ? '+' : '') + n.toFixed(d)
/** Grouped thousands with exactly 2 decimals, sign kept. */
export const group = (n: number): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Grouped thousands with up to 2 decimals. */
export const trimmed = (n: number): string =>
  n.toLocaleString('en-US', { maximumFractionDigits: 2 })
/** Number that is not finite shows a dash. */
export const f2 = (n: number): string => (Number.isFinite(n) ? n.toFixed(2) : '—')
export const fs = (n: number): string => (Number.isFinite(n) ? signed(n) : '—')
export const fp = (n: number): string => (Number.isFinite(n) ? n.toFixed(2) + '%' : '—')
/** Whole numbers stay whole, others get 2 decimals. */
export const plain = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(2))
/** Quote price: more decimals the smaller the price. */
export const quotePrice = (p: number): string =>
  p >= 100 ? p.toFixed(2) : p >= 1 ? p.toFixed(3) : p.toFixed(5)
export const nameOf = (sym: string) => instrumentLabel(sym).replace(/^[a-z]+:/, '')

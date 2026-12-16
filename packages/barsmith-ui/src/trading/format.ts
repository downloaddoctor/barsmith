import { instrumentLabel } from '@barsmith/data-adapters'

// Display helpers for money and symbols, shared by the trading data (accountTypes.ts) and the trade cards.
export const ccyOf = (sym: string) =>
  sym.startsWith('upstox:') || sym.startsWith('navia:') || /\.(NS|BO)$/.test(sym) ? 'INR' : 'USD'
export const amount = (n: number) =>
  Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const nameOf = (sym: string) => instrumentLabel(sym).replace(/^[a-z]+:/, '')

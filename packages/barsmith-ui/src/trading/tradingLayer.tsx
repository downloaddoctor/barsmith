import { createContext, useContext, useSyncExternalStore } from 'react'
import { hasCredential, onCredentialChange } from '@barsmith/data-adapters'
import { useNaviaData } from './naviaData'
import './brokerAccounts'
import { anyBrokerUsable, brokerUsable, useTrading } from './trading'
import { useOrders } from './ordersStore'
import type { ReactNode } from 'react'
import { useImportedData } from './importedData'
import { usePaperData } from './paperData'
import { useLiveData } from './upstoxData'
import { useBrokerCard, useImportedCard, usePaperCard } from './accountCards'
import type { AccountCard } from './accountCards'
import type { AccountData, OpenItem } from './accountTypes'
import type { Order } from './orders'
import { positionsOf } from './positions'
import { adjustOrders } from './splits'
import type { Split } from './splits'
import { ADAPTERS } from './accountAdapter'
import type { AccountAdapter, AccountCaps, AccountKind } from './accountAdapter'

export type { AccountAdapter, AccountCaps, AccountKind }

/** Cost of the open positions of some imported orders (what the card calls Invested). */
export function investedOf(orders: Order[], splits: Record<string, Split[]>): number {
  let sum = 0
  positionsOf(adjustOrders(orders, splits)).forEach((p) => {
    sum += Math.abs(p.net) * p.avg
  })
  return sum
}

/** The trading layer: every account (paper, live broker, imported report) is read through one AccountView. The UI never branches on the source. */
export interface AccountSummary {
  // cost of the open positions
  cost: number
  // open P&L of the positions that have a price
  floating: number
  // false until the prices of the account have arrived
  ready: boolean
}

export interface AccountView {
  kind: AccountKind
  data: AccountData
  summary: AccountSummary
  card: AccountCard
  adapter: AccountAdapter
  caps: AccountCaps
}

export const pnlOf = (p: OpenItem): number | null =>
  p.ltp === null ? null : (p.ltp - p.avg) * p.net * p.mult

export function summarize(data: AccountData): AccountSummary {
  let cost = 0
  let floating = 0
  let priced = 0
  for (const p of data.open) {
    cost += Math.abs(p.net) * p.avg * p.mult
    const pnl = pnlOf(p)
    if (pnl === null) continue
    floating += pnl
    priced++
  }
  return { cost, floating, ready: !data.loading && (data.open.length === 0 || priced > 0) }
}

const Ctx = createContext<AccountView | null>(null)

/** The shown account; only valid inside AccountScope. */
export function useAccount(): AccountView {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAccount needs an AccountScope')
  return v
}

function Provide({
  children,
  ...view
}: Omit<AccountView, 'caps' | 'adapter'> & { children: ReactNode }) {
  const adapter = ADAPTERS[view.kind]
  return <Ctx.Provider value={{ ...view, adapter, caps: adapter.caps }}>{children}</Ctx.Provider>
}

// one component per source: each calls only its own hooks, so the others never poll
function PaperScope({ children }: { children: ReactNode }) {
  const data = usePaperData()
  const card = usePaperCard(data)
  return (
    <Provide kind="paper" data={data} summary={summarize(data)} card={card}>
      {children}
    </Provide>
  )
}
function UpstoxScope({ children }: { children: ReactNode }) {
  const data = useLiveData()
  const card = useBrokerCard(data, 'upstox')
  return (
    <Provide kind="live" data={data} summary={summarize(data)} card={card}>
      {children}
    </Provide>
  )
}
function NaviaScope({ children }: { children: ReactNode }) {
  const data = useNaviaData()
  const card = useBrokerCard(data, 'navia')
  return (
    <Provide kind="live" data={data} summary={summarize(data)} card={card}>
      {children}
    </Provide>
  )
}
// Navia is shown when it is connected and either Upstox is not or Navia is the picked broker
function LiveScope({ children }: { children: ReactNode }) {
  const navia = useSyncExternalStore(onCredentialChange, () => hasCredential('navia'))
  const upstox = useSyncExternalStore(onCredentialChange, () => brokerUsable('upstox'))
  const pref = useTrading((s) => s.broker)
  return navia && (!upstox || pref === 'navia') ? (
    <NaviaScope>{children}</NaviaScope>
  ) : (
    <UpstoxScope>{children}</UpstoxScope>
  )
}
function ImportedScope({ children }: { children: ReactNode }) {
  const data = useImportedData()
  const summary = summarize(data)
  const card = useImportedCard(summary)
  return (
    <Provide kind="imported" data={data} summary={summary} card={card}>
      {children}
    </Provide>
  )
}

/** The kind of the shown account (see activeKind), re-read when the orders, the mode or a broker login change. */
export function useActiveKind(): AccountKind {
  const mode = useTrading((s) => s.mode)
  const imported = useOrders((s) => s.imported && s.all.length > 0)
  const connected = useSyncExternalStore(onCredentialChange, anyBrokerUsable)
  return imported ? 'imported' : mode === 'live' && connected ? 'live' : 'paper'
}

/** The adapter of the shown account; works outside AccountScope. */
export function useAdapter(): AccountAdapter {
  return ADAPTERS[useActiveKind()]
}

export function AccountScope({ kind, children }: { kind: AccountKind; children: ReactNode }) {
  if (kind === 'live') return <LiveScope>{children}</LiveScope>
  if (kind === 'imported') return <ImportedScope>{children}</ImportedScope>
  return <PaperScope>{children}</PaperScope>
}

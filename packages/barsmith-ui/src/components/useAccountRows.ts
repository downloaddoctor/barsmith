import { useSyncExternalStore } from 'react'
import { getCredential, onCredentialChange } from '@barsmith/data-adapters'
import { BROKER_NAMES, pickBroker, storedRealized, useTrading } from '../trading/trading'
import { isCurrent, useBrokerAccounts } from '../trading/brokerAccounts'
import { groupOf, useOrders } from '../trading/ordersStore'
import { reportAccounts } from '../trading/accountCards'
import { investedOf } from '../trading/tradingLayer'
import { useSplitsFor } from '../trading/splits'
import { DEFAULTS, useTradeSettings } from '../trading/tradeSettings'

export interface AccountRow {
  id: string
  kind: 'demo' | 'real' | 'imported'
  name: string
  sub: string
  // last known figure of an account that is not shown
  value?: number
  active: boolean
  select: () => void
  // present when the account can be removed
  remove?: () => void
}

// changes whenever a broker login is added, removed or switched
const logins = () => ['upstox', 'navia'].map((b) => getCredential(b) ?? '').join('|')

/** Every account of the user in one list: picking one makes it the shown account. */
export function useAccountRows(): AccountRow[] {
  useSyncExternalStore(onCredentialChange, logins)
  const mode = useTrading((s) => s.mode)
  const setMode = useTrading((s) => s.setMode)
  const demo = useTrading((s) => s.accounts)
  const activeId = useTrading((s) => s.activeId)
  const paper = useTrading((s) => s.paper)
  const picked = useTrading((s) => s.broker)
  const switchAccount = useTrading((s) => s.switchAccount)
  const removeAccount = useTrading((s) => s.removeAccount)
  const capital = useTradeSettings((s) => s.capital)
  const real = useBrokerAccounts((s) => s.accounts)
  const switchTo = useBrokerAccounts((s) => s.switchTo)
  const imported = useOrders((s) => s.imported && s.all.length > 0)
  const reports = useOrders((s) => s.reports)
  const selected = useOrders((s) => s.selected)
  const broker = useOrders((s) => s.broker)
  const orders = useOrders((s) => s.all)
  const splits = useSplitsFor([...new Set(orders.map((o) => o.sym))].sort())
  const usable = pickBroker(picked)
  const activeBroker = usable ?? picked
  const leaveReports = () => useOrders.getState().setImported(false)
  const showReport = (id: string, name: string) => () => {
    useOrders.getState().select(id, name)
    useOrders.getState().setImported(true)
  }

  const rows: AccountRow[] = demo.map((a) => ({
    id: 'demo:' + a.id,
    kind: 'demo',
    name: a.name,
    sub: 'Demo · ' + a.number,
    value:
      a.id === activeId
        ? capital + paper.realized
        : (a.capital ?? DEFAULTS.capital) + storedRealized(a.id),
    active: !imported && (mode === 'paper' || !usable) && a.id === activeId,
    select: () => {
      leaveReports()
      setMode('paper')
      switchAccount(a.id)
    },
    remove: demo.length > 1 ? () => removeAccount(a.id) : undefined
  }))
  for (const a of real) {
    rows.push({
      id: 'real:' + a.id,
      kind: 'real',
      name: a.label,
      sub: 'Real · ' + BROKER_NAMES[a.broker],
      active: !imported && mode === 'live' && activeBroker === a.broker && isCurrent(a),
      select: () => {
        leaveReports()
        switchTo(a.id)
        setMode('live')
      }
    })
  }
  const list = reportAccounts(reports)
  for (const a of list) {
    const mine = orders.filter(
      (o) =>
        !!o.src && groupOf(o.src, reports[o.src]) === a.id && reports[o.src]?.broker === a.broker
    )
    rows.push({
      id: 'imported:' + a.id + '|' + a.broker,
      kind: 'imported',
      name: a.name,
      sub: a.broker,
      value: investedOf(mine, splits),
      active: imported && selected === a.id && broker === a.broker,
      select: showReport(a.id, a.broker)
    })
  }
  if (list.length > 1) {
    rows.push({
      id: 'imported:all',
      kind: 'imported',
      name: 'All imported',
      sub: list.length + ' reports',
      value: investedOf(orders, splits),
      active: imported && !selected && !broker,
      select: showReport('', '')
    })
  }
  return rows
}

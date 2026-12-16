import { useSyncExternalStore } from 'react'
import { getCredential, onCredentialChange } from '@barsmith/data-adapters'
import { BROKER_NAMES, pickBroker, useTrading } from '../trading/trading'
import { isCurrent, useBrokerAccounts } from '../trading/brokerAccounts'
import { useOrders } from '../trading/ordersStore'

export interface AccountRow {
  id: string
  // a demo account is served by the simulator, a real one by a broker; everything else treats them alike
  kind: 'demo' | 'real'
  name: string
  sub: string
  active: boolean
  select: () => void
}

// changes whenever a broker login is added, removed or switched
const logins = () => ['upstox', 'navia'].map((b) => getCredential(b) ?? '').join('|')

/** Every account the user can trade with, demo and real in one list: picking one makes it the shown account. */
export function useAccountRows(): AccountRow[] {
  useSyncExternalStore(onCredentialChange, logins)
  const mode = useTrading((s) => s.mode)
  const setMode = useTrading((s) => s.setMode)
  const demo = useTrading((s) => s.accounts)
  const activeId = useTrading((s) => s.activeId)
  const picked = useTrading((s) => s.broker)
  const switchAccount = useTrading((s) => s.switchAccount)
  const real = useBrokerAccounts((s) => s.accounts)
  const switchTo = useBrokerAccounts((s) => s.switchTo)
  const imported = useOrders((s) => s.imported && s.all.length > 0)
  const activeBroker = pickBroker(picked) ?? picked
  const leaveReports = () => useOrders.getState().setImported(false)

  const rows: AccountRow[] = demo.map((a) => ({
    id: 'demo:' + a.id,
    kind: 'demo',
    name: a.name,
    sub: 'Demo · ' + a.number,
    active: !imported && mode === 'paper' && a.id === activeId,
    select: () => {
      leaveReports()
      setMode('paper')
      switchAccount(a.id)
    }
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
  return rows
}

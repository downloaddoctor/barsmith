import { useCallback, useEffect, useRef, useState } from 'react'
import { useTrading } from '../trading/trading'

type Panel =
  'console' | 'strategy' | 'mcp' | 'accounts' | 'watchlist' | 'alerts' | 'objects' | 'journal'

const TITLES: Record<Panel, string> = {
  console: 'Script editor',
  strategy: 'Strategy report',
  mcp: 'MCP',
  accounts: 'Accounts',
  watchlist: 'Watchlist',
  alerts: 'Alerts',
  objects: 'Object tree',
  journal: 'Journal'
}

// Side-column dock: at most one side panel is open. The order panel (trading draft for the symbol)
// shares the column, so it counts as one of them.
export function useSidePanels(symbolName: string) {
  const [panel, setPanel] = useState<Panel | null>(() =>
    new URLSearchParams(window.location.search).has('mcp') ? 'mcp' : null
  )
  const orderOpen = useTrading((s) => s.draft?.sym === symbolName)
  console.log('[side-panels]', {
    symbolName,
    draftSym: useTrading.getState().draft?.sym ?? null,
    orderOpen
  })
  const [orderDock, setOrderDock] = useState<HTMLDivElement | null>(null)
  // the order panel covers Accounts (which returns when it closes) and closes any other panel
  const active = orderOpen ? null : panel
  useEffect(() => {
    if (orderOpen) setPanel((p) => (p === 'accounts' ? p : null))
  }, [orderOpen])
  // opening a panel closes the order panel
  const show = useCallback((next: Panel | null) => {
    if (next) useTrading.getState().setDraft(null)
    setPanel(next)
  }, [])
  const toggle = (next: Panel) => () => show(active === next ? null : next)

  const consoleOpen = active === 'console'
  // Console loads on first open, then stays mounted (hidden) so its state survives toggling.
  const consoleMountedRef = useRef(false)
  if (consoleOpen) consoleMountedRef.current = true
  useEffect(() => {
    const open = () => show('console')
    window.addEventListener('barsmith:open-console', open)
    return () => window.removeEventListener('barsmith:open-console', open)
  }, [show])
  const onEditAlerts = useCallback(() => show('alerts'), [show])
  // a first report opens by itself only when the column is free, so it never replaces the editor
  const openStrategy = () => {
    if (!orderOpen) setPanel((p) => p ?? 'strategy')
  }

  const objectsOpen = active === 'objects'
  const alertsOpen = active === 'alerts'
  const journalOpen = active === 'journal'
  const accountsOpen = active === 'accounts'
  const mcpOpen = active === 'mcp'
  const strategyOpen = active === 'strategy'
  const watchlistOpen = active === 'watchlist'

  const rail = {
    symbol: symbolName,
    watchlistOpen,
    alertsOpen,
    journalOpen,
    strategyOpen,
    objectsOpen,
    consoleOpen,
    mcpOpen,
    accountsOpen,
    orderOpen,
    onToggleWatchlist: toggle('watchlist'),
    onToggleAlerts: toggle('alerts'),
    onToggleJournal: toggle('journal'),
    onToggleStrategy: toggle('strategy'),
    onToggleObjects: toggle('objects'),
    onToggleConsole: toggle('console'),
    onToggleMcp: toggle('mcp'),
    onToggleAccounts: toggle('accounts')
  }
  const panelTitle = orderOpen ? 'Order panel' : panel ? TITLES[panel] : ''
  const closePanels = () => {
    setPanel(null)
    useTrading.getState().setDraft(null)
  }

  return {
    consoleOpen,
    consoleMountedRef,
    objectsOpen,
    alertsOpen,
    journalOpen,
    accountsOpen,
    mcpOpen,
    strategyOpen,
    watchlistOpen,
    openStrategy,
    orderOpen,
    orderDock,
    setOrderDock,
    onEditAlerts,
    rail,
    panelTitle,
    closePanels
  }
}

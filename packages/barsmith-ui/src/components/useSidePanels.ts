import { useCallback, useEffect, useRef, useState } from 'react'
import { useTrading } from '../trading/trading'

// Side-column dock: open state of every side panel, their mutual exclusivity, the rail toggle handlers,
// the panel title and close-all. The order panel (trading draft for the symbol) shares the same column.
export function useSidePanels(symbolName: string) {
  const [consoleOpen, setConsoleOpen] = useState(false)
  // Console loads on first open, then stays mounted (hidden) so its state survives toggling.
  const consoleMountedRef = useRef(false)
  if (consoleOpen) consoleMountedRef.current = true
  useEffect(() => {
    const open = () => setConsoleOpen(true)
    window.addEventListener('barsmith:open-console', open)
    return () => window.removeEventListener('barsmith:open-console', open)
  }, [])
  const [objectsOpen, setObjectsOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [journalOpen, setJournalOpen] = useState(false)
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [mcpOpen, setMcpOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('mcp')
  )
  const [strategyOpen, setStrategyOpen] = useState(false)
  const [watchlistOpen, setWatchlistOpen] = useState(false)
  const onEditAlerts = useCallback(() => {
    setWatchlistOpen(false)
    setObjectsOpen(false)
    setAlertsOpen(true)
  }, [])
  useEffect(() => {
    if (watchlistOpen || objectsOpen || alertsOpen || journalOpen) setAccountsOpen(false)
  }, [watchlistOpen, objectsOpen, alertsOpen, journalOpen])
  // the order panel shares the side column: opening it closes the other panels and the reverse
  const orderOpen = useTrading((s) => s.draft?.sym === symbolName)
  const [orderDock, setOrderDock] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!orderOpen) return
    setWatchlistOpen(false)
    setObjectsOpen(false)
    setAlertsOpen(false)
    setJournalOpen(false)
  }, [orderOpen])
  useEffect(() => {
    if (watchlistOpen || objectsOpen || alertsOpen || journalOpen)
      useTrading.getState().setDraft(null)
  }, [watchlistOpen, objectsOpen, alertsOpen, journalOpen])

  const rail = {
    symbol: symbolName,
    watchlistOpen: watchlistOpen,
    alertsOpen: alertsOpen,
    journalOpen: journalOpen,
    onToggleJournal: () => {
      setWatchlistOpen(false)
      setObjectsOpen(false)
      setAlertsOpen(false)
      setJournalOpen((v) => !v)
    },
    strategyOpen: strategyOpen,
    onToggleStrategy: () => setStrategyOpen((v) => !v),
    objectsOpen: objectsOpen,
    consoleOpen: consoleOpen,
    onToggleWatchlist: () => {
      setAlertsOpen(false)
      setObjectsOpen(false)
      setJournalOpen(false)
      setWatchlistOpen((v) => !v)
    },
    onToggleAlerts: () => {
      setWatchlistOpen(false)
      setObjectsOpen(false)
      setJournalOpen(false)
      setAlertsOpen((v) => !v)
    },
    mcpOpen: mcpOpen,
    onToggleMcp: () => setMcpOpen((v) => !v),
    onToggleObjects: () => {
      setWatchlistOpen(false)
      setAlertsOpen(false)
      setJournalOpen(false)
      setObjectsOpen((v) => !v)
    },
    accountsOpen: accountsOpen,
    onToggleAccounts: () => {
      setWatchlistOpen(false)
      setObjectsOpen(false)
      setAlertsOpen(false)
      setJournalOpen(false)
      // from the order panel this goes back to the accounts
      if (orderOpen) {
        useTrading.getState().setDraft(null)
        setAccountsOpen(true)
      } else setAccountsOpen((v) => !v)
    },
    orderOpen: orderOpen,
    onToggleConsole: () => setConsoleOpen((v) => !v)
  }
  const panelTitle = consoleOpen
    ? 'Script editor'
    : strategyOpen
      ? 'Strategy report'
      : mcpOpen
        ? 'MCP'
        : orderOpen
          ? 'Order panel'
          : accountsOpen
            ? 'Accounts'
            : watchlistOpen
              ? 'Watchlist'
              : alertsOpen
                ? 'Alerts'
                : objectsOpen
                  ? 'Object tree'
                  : journalOpen
                    ? 'Journal'
                    : ''
  const closePanels = () => {
    setWatchlistOpen(false)
    setObjectsOpen(false)
    setAlertsOpen(false)
    setAccountsOpen(false)
    setJournalOpen(false)
    setStrategyOpen(false)
    setConsoleOpen(false)
    setMcpOpen(false)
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
    setStrategyOpen,
    orderOpen,
    orderDock,
    setOrderDock,
    onEditAlerts,
    rail,
    panelTitle,
    closePanels
  }
}

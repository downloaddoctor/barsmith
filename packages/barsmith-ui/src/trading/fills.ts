import { useEffect, useState, useSyncExternalStore } from 'react'
import { hasCredential, onCredentialChange, parseInstrument } from '@barsmith/data-adapters'
import { upstoxFills } from './accountData'
import { naviaFills } from './naviaData'
import type { Order } from './orders'

// executions of each broker, keyed by its data provider id
const SOURCES: Record<string, () => Promise<Order[]>> = {
  upstox: upstoxFills,
  navia: naviaFills
}
const NONE: Order[] = []

/** Live executions of the account behind a chart symbol; nothing is requested for other symbols. */
export function useFills(symbol: string): Order[] {
  const id = parseInstrument(symbol)?.provider.id ?? ''
  const connected = useSyncExternalStore(onCredentialChange, () => !!id && hasCredential(id))
  const on = connected && id in SOURCES
  const [got, setGot] = useState({ id: '', orders: NONE })
  useEffect(() => {
    if (!on) return
    let off = false
    const load = async () => {
      if (document.visibilityState === 'hidden') return
      try {
        const orders = await SOURCES[id]()
        if (!off) setGot({ id, orders })
      } catch {
        // retried on the next poll
      }
    }
    void load()
    const t = setInterval(() => void load(), 10000)
    return () => {
      off = true
      clearInterval(t)
    }
  }, [id, on])
  return on && got.id === id ? got.orders : NONE
}

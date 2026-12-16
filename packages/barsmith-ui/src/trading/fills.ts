import { useEffect, useState, useSyncExternalStore } from 'react'
import { hasCredential, onCredentialChange, parseInstrument } from '@barsmith/data-adapters'
import { upstoxFills } from './upstoxData'
import { naviaFills } from './naviaData'
import { onForget } from './shared'
import type { Order } from './orders'

// executions of each broker, keyed by its data provider id
const SOURCES: Record<string, () => Promise<Order[]>> = {
  upstox: upstoxFills,
  navia: naviaFills
}
const NONE: Order[] = []

/** Live executions of the account behind a chart symbol. Asked once when the chart shows the symbol, again only when an order was placed or cancelled (no polling); nothing is requested for other symbols. */
export function useFills(symbol: string): Order[] {
  const id = parseInstrument(symbol)?.provider.id ?? ''
  const connected = useSyncExternalStore(onCredentialChange, () => !!id && hasCredential(id))
  const on = connected && id in SOURCES
  const [got, setGot] = useState({ id: '', orders: NONE })
  useEffect(() => {
    if (!on) return
    let off = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = async () => {
      try {
        const orders = await SOURCES[id]()
        if (!off) setGot({ id, orders })
      } catch {
        // asked again on the next order change
      }
    }
    void load()
    // several caches may be dropped in one go: one reload serves them all
    const stop = onForget(() => {
      clearTimeout(timer)
      timer = setTimeout(() => void load(), 50)
    })
    return () => {
      off = true
      clearTimeout(timer)
      stop()
    }
  }, [id, on])
  return on && got.id === id ? got.orders : NONE
}

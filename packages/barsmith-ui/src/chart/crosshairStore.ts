import { useSyncExternalStore } from 'react'

export interface CrosshairInfo {
  time: number
  price: number
}

// Crosshair position lives outside React state in App, so moving the pointer re-renders only the
// small label components that subscribe here, not the whole chart tree.
let current: CrosshairInfo | null = null
const listeners = new Set<() => void>()

export function setCrosshair(info: CrosshairInfo | null): void {
  if (info === null && current === null) return
  if (info && current && info.time === current.time && info.price === current.price) return
  current = info
  for (const l of listeners) l()
}

/** Non-reactive read of the latest crosshair (for key handlers). */
export function getCrosshair(): CrosshairInfo | null {
  return current
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Non-React subscription: lets HTML labels move by ref with no React render per mouse move. */
export const subscribeCrosshair = subscribe

export function useCrosshair(): CrosshairInfo | null {
  return useSyncExternalStore(subscribe, () => current)
}

export function useCrosshairTime(): number | null {
  return useSyncExternalStore(subscribe, () => (current ? current.time : null))
}

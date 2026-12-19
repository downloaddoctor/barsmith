import { useSyncExternalStore } from 'react'
import type { Viewport } from '@barsmith/chart-engine'

// The chart viewport lives outside React state, like the crosshair (crosshairStore.ts): components that need it
// subscribe here, so a pan step re-renders only them and not the whole ChartApp tree.
let current: Viewport | null = null
const listeners = new Set<() => void>()

export function getViewport(): Viewport | null {
  return current
}

/** Same contract as a React state setter: a value or an updater of the previous viewport. */
export function setViewport(
  next: Viewport | null | ((vp: Viewport | null) => Viewport | null)
): void {
  const v = typeof next === 'function' ? next(current) : next
  if (v === current) return
  current = v
  for (const l of listeners) l()
}

export function subscribeViewport(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useViewport(): Viewport | null {
  return useSyncExternalStore(subscribeViewport, getViewport)
}

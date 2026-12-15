import { useEffect, useState, useSyncExternalStore } from 'react'
import { kv } from './kv'
import { local } from './local'

/** Live localStorage value: re-renders on own writes and on changes from other tabs. */
export function useLocal<T>(
  key: string,
  fallback: T,
  valid?: (v: unknown) => boolean
): [T, (v: T) => void] {
  const raw = useSyncExternalStore(
    (fn) => local.subscribe(key, fn),
    () => local.getRaw(key)
  )
  let value = fallback
  if (raw !== null) {
    try {
      const v: unknown = JSON.parse(raw)
      if (!valid || valid(v)) value = v as T
    } catch {
      // corrupt: fallback
    }
  }
  return [value, (v: T) => local.set(key, v)]
}

/** Live IndexedDB value: starts as the fallback, loads once, then follows every write of any tab. */
export function useKv<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(fallback)
  useEffect(() => {
    let alive = true
    const read = () =>
      void kv.load<T>(key, fallback).then((v) => {
        if (alive) setValue(v)
      })
    read()
    const off = kv.subscribe(key, read)
    return () => {
      alive = false
      off()
    }
    // fallback is only the initial value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [value, (v: T) => void kv.save(key, v)]
}

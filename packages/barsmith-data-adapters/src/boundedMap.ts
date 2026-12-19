// A Map that bounds itself, so no call site sweeps or caps by hand.
// - set() evicts the oldest entries past `max` (a Map keeps insertion order, so this is O(1) per call)
// - get() refreshes recency (LRU) and drops an entry whose ttl has passed
// No timers: all work happens inside get and set.
export class BoundedMap<K, V> {
  private readonly m = new Map<K, { v: V; at: number; ttl: number }>()

  constructor(
    private readonly max: number,
    private readonly ttlMs = Infinity
  ) {}

  get size(): number {
    return this.m.size
  }

  get(key: K): V | undefined {
    const e = this.m.get(key)
    if (!e) return undefined
    if (Date.now() - e.at >= e.ttl) {
      this.m.delete(key)
      return undefined
    }
    this.m.delete(key)
    this.m.set(key, e)
    return e.v
  }

  /** `ttl` overrides the default lifetime of this one entry. */
  set(key: K, v: V, ttl: number = this.ttlMs): this {
    this.m.delete(key)
    this.m.set(key, { v, at: Date.now(), ttl })
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value as K)
    return this
  }

  delete(key: K): boolean {
    return this.m.delete(key)
  }

  clear(): void {
    this.m.clear()
  }

  /** A copy of the keys, so entries can be deleted while looping. */
  keys(): K[] {
    return [...this.m.keys()]
  }
}

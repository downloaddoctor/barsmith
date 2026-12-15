import { mergeBars } from '@barsmith/data-adapters'
import type { Bar } from '@barsmith/data-adapters'
import { loadKv, saveKv } from './storage'

// Named imported datasets: chunked OPFS files (CHUNK bars per file) with IndexedDB fallback.
// kv 'dataset-index' = DatasetInfo[], 'dataset-active' = name, 'dataset-rows:<name>' = rows (idb store).
// OPFS layout: ds-<name>.<k>.bin per chunk k, ds-<name>#g<gen>.<k>.bin after a full rewrite (legacy single file
// ds-<name>.bin is converted on next save).
// Chunk encodings: raw = Float64 rows [t,o,h,l,c,v]; 'd1' (lossless) = Float64 header [n, baseTime],
// Int32 time deltas (padded to 8 bytes), then Float64 columns open/high/low/close/volume.
const INDEX = 'dataset-index'
const ACTIVE = 'dataset-active'
const COLS = 6
const HEAD = 16
export const CHUNK = 32768

export interface DatasetInfo {
  name: string
  count: number
  store: 'opfs' | 'idb'
  // cheap header: lets saveDataset skip rewriting an unchanged dataset
  first?: number
  last?: number
  sig?: number
  // sig of all bars but the last: tail-only savers use it to keep the chunks before a corrected forming bar
  psig?: number
  // bars per chunk file; absent = legacy single file (opfs) or idb rows
  chunk?: number
  // chunk encoding; absent = raw Float64 rows
  enc?: 'd1'
  // chunk file generation: full rewrites go to new files and the index flips to them (crash safety)
  gen?: number
}

const chunkCount = (n: number) => Math.ceil(n / CHUNK)

// Strided fingerprint (<= 64 sampled bars + last): O(1) vs O(n), catches edits/merges in practice.
function fingerprint(bars: Bar[], n: number = bars.length): number {
  let h = n
  const step = Math.max(1, Math.floor(n / 64))
  for (let i = 0; i < n; i += step) h = (h * 31 + bars[i].close * 1009 + bars[i].time) % 1e12
  const l = bars[n - 1]
  if (l) h = (h * 31 + l.close * 1009 + l.time + (l.volume ?? 0)) % 1e12
  return h
}

const fileOf = (name: string) => 'ds-' + encodeURIComponent(name) + '.bin'
// '#' never occurs in an encoded name, so generations cannot collide with other datasets
const chunkFile = (name: string, k: number, gen = 0) =>
  'ds-' + encodeURIComponent(name) + (gen ? '#g' + gen : '') + '.' + k + '.bin'
const rowsKey = (name: string) => 'dataset-rows:' + name

function pack(bars: Bar[], from = 0, to = bars.length): Float64Array<ArrayBuffer> {
  const a = new Float64Array(new ArrayBuffer((to - from) * COLS * 8))
  for (let i = from; i < to; i++) {
    const b = bars[i]
    const o = (i - from) * COLS
    a[o] = b.time
    a[o + 1] = b.open
    a[o + 2] = b.high
    a[o + 3] = b.low
    a[o + 4] = b.close
    a[o + 5] = b.volume ?? 0
  }
  return a
}

function unpack(a: Float64Array): Bar[] {
  const n = Math.floor(a.length / COLS)
  const out: Bar[] = new Array(n)
  for (let k = 0, i = 0; k < n; k++, i += COLS) {
    out[k] = {
      time: a[i],
      open: a[i + 1],
      high: a[i + 2],
      low: a[i + 3],
      close: a[i + 4],
      volume: a[i + 5]
    }
  }
  return out
}

// True when bars[from..to) can use the delta encoding losslessly (integer times, int32 deltas).
function canEncode(bars: Bar[], from: number, to: number): boolean {
  for (let i = from; i < to; i++) {
    const t = bars[i].time
    if (!Number.isInteger(t)) return false
    if (i > from) {
      const d = t - bars[i - 1].time
      if (d < -2147483648 || d > 2147483647) return false
    }
  }
  return true
}

function packDelta(bars: Bar[], from: number, to: number): ArrayBuffer {
  const n = to - from
  const deltaBytes = Math.ceil(n / 2) * 8
  const buf = new ArrayBuffer(HEAD + deltaBytes + n * 5 * 8)
  const head = new Float64Array(buf, 0, 2)
  head[0] = n
  head[1] = n > 0 ? bars[from].time : 0
  const dt = new Int32Array(buf, HEAD, n)
  const cols = new Float64Array(buf, HEAD + deltaBytes, n * 5)
  for (let i = 0; i < n; i++) {
    const b = bars[from + i]
    dt[i] = i === 0 ? 0 : b.time - bars[from + i - 1].time
    cols[i] = b.open
    cols[n + i] = b.high
    cols[2 * n + i] = b.low
    cols[3 * n + i] = b.close
    cols[4 * n + i] = b.volume ?? 0
  }
  return buf
}

function unpackDelta(buf: ArrayBuffer): Bar[] {
  const head = new Float64Array(buf, 0, 2)
  const n = head[0]
  const deltaBytes = Math.ceil(n / 2) * 8
  const dt = new Int32Array(buf, HEAD, n)
  const cols = new Float64Array(buf, HEAD + deltaBytes, n * 5)
  const out: Bar[] = new Array(n)
  let t = head[1]
  for (let i = 0; i < n; i++) {
    t += dt[i]
    out[i] = {
      time: t,
      open: cols[i],
      high: cols[n + i],
      low: cols[2 * n + i],
      close: cols[3 * n + i],
      volume: cols[4 * n + i]
    }
  }
  return out
}

async function opfsRoot(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await navigator.storage?.getDirectory?.()) ?? null
  } catch {
    return null
  }
}

// Reads chunks k0..k1 (inclusive) into one bar array.
async function readChunks(
  root: FileSystemDirectoryHandle,
  name: string,
  k0: number,
  k1: number,
  enc: boolean,
  gen = 0
): Promise<Bar[]> {
  const parts: Bar[][] = []
  let total = 0
  for (let k = k0; k <= k1; k++) {
    const file = await (await root.getFileHandle(chunkFile(name, k, gen))).getFile()
    const ab = await file.arrayBuffer()
    const part = enc ? unpackDelta(ab) : unpack(new Float64Array(ab))
    parts.push(part)
    total += part.length
  }
  if (parts.length === 1) return parts[0]
  const out: Bar[] = new Array(total)
  let at = 0
  for (const p of parts) {
    for (let i = 0; i < p.length; i++) out[at++] = p[i]
  }
  return out
}

// createWritable replaces the file only on close, so one chunk write is atomic
async function writeChunk(
  root: FileSystemDirectoryHandle,
  name: string,
  k: number,
  gen: number,
  bars: Bar[],
  from: number,
  to: number,
  enc: boolean
): Promise<void> {
  const fh = await root.getFileHandle(chunkFile(name, k, gen), { create: true })
  const w = await fh.createWritable()
  await w.write(enc ? packDelta(bars, from, to) : pack(bars, from, to))
  await w.close()
}

async function removeChunks(
  root: FileSystemDirectoryHandle,
  name: string,
  from: number,
  to: number,
  gen: number
): Promise<void> {
  for (let k = from; k < to; k++) {
    try {
      await root.removeEntry(chunkFile(name, k, gen))
    } catch {
      // already gone
    }
  }
}

export async function listDatasets(): Promise<DatasetInfo[]> {
  const v = await loadKv<unknown>(INDEX, [])
  return Array.isArray(v) ? (v as DatasetInfo[]) : []
}

export async function getActiveDataset(): Promise<string | null> {
  return loadKv<string | null>(ACTIVE, null)
}

export async function setActiveDataset(name: string | null): Promise<void> {
  await saveKv(ACTIVE, name)
}

// Writes touch the shared index (read, modify, write): run them one at a time so concurrent saves never drop an entry.
let writeQueue: Promise<unknown> = Promise.resolve()
function serialized<T>(job: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(job, job)
  writeQueue = run.catch(() => undefined)
  return run
}

/** `tailOnly`: the caller only ever changes the last stored bar and appends (or prepends) around it. */
export function saveDataset(name: string, bars: Bar[], tailOnly = false): Promise<'opfs' | 'idb'> {
  return serialized(() => saveDatasetNow(name, bars, tailOnly))
}

export function deleteDataset(name: string): Promise<void> {
  return serialized(() => deleteDatasetNow(name))
}

async function saveDatasetNow(
  name: string,
  bars: Bar[],
  tailOnly: boolean
): Promise<'opfs' | 'idb'> {
  const n = bars.length
  const first = bars[0]?.time ?? 0
  const last = bars[n - 1]?.time ?? 0
  const sig = fingerprint(bars)
  const prev = (await listDatasets()).find((d) => d.name === name)
  if (prev && prev.count === n && prev.first === first && prev.last === last && prev.sig === sig) {
    // unchanged: no pack (6xNx8 bytes), no rewrite
    await saveKv(ACTIVE, name)
    return prev.store
  }
  let store: 'opfs' | 'idb' = 'idb'
  let enc = false
  const oldGen = prev?.gen ?? 0
  let gen = oldGen
  const root = await opfsRoot()
  if (root) {
    try {
      // Unchanged stored prefix (same first bar + prefix fingerprint): only the chunk holding the first
      // changed bar and the new chunks are written, O(new bars) instead of O(n).
      let kept = 0
      if (prev && prev.store === 'opfs' && prev.chunk === CHUNK && prev.first === first) {
        if (prev.count > 0 && prev.count < n && prev.sig === fingerprint(bars, prev.count))
          kept = prev.count
        else if (
          tailOnly &&
          prev.count > 1 &&
          prev.count <= n &&
          prev.psig === fingerprint(bars, prev.count - 1)
        )
          kept = prev.count - 1
      }
      let appendOk = kept > 0
      let startBar = Math.floor(kept / CHUNK) * CHUNK
      enc = canEncode(bars, startBar, n)
      if (appendOk && !!prev?.enc !== enc) {
        // encoding changed: the untouched prefix chunks would be in the wrong format
        appendOk = false
        startBar = 0
        enc = canEncode(bars, 0, n)
      }
      // a rewrite from the first chunk goes to new files: the stored copy stays whole until the index flips
      if (startBar === 0 && prev?.chunk) gen = oldGen + 1
      for (let k = startBar / CHUNK; k < chunkCount(n); k++) {
        const to = Math.min(n, (k + 1) * CHUNK)
        await writeChunk(root, name, k, gen, bars, k * CHUNK, to, enc)
      }
      store = 'opfs'
    } catch {
      // fall through to IndexedDB
    }
  }
  // rows that could not be stored must not replace the copy the index points at
  if (store === 'idb' && !(await saveKv(rowsKey(name), pack(bars)))) return prev?.store ?? store
  const list = (await listDatasets()).filter((d) => d.name !== name)
  list.push({
    name,
    count: n,
    store,
    first,
    last,
    sig,
    psig: n > 1 ? fingerprint(bars, n - 1) : undefined,
    chunk: store === 'opfs' ? CHUNK : undefined,
    enc: store === 'opfs' && enc ? 'd1' : undefined,
    gen: store === 'opfs' && gen ? gen : undefined
  })
  if (await saveKv(INDEX, list)) {
    // the new copy is committed: drop what it replaced
    if (store === 'opfs') await saveKv(rowsKey(name), null)
    if (root && prev?.store === 'opfs') {
      if (!prev.chunk) {
        try {
          await root.removeEntry(fileOf(name))
        } catch {
          // none
        }
      } else {
        const keep = store === 'opfs' && gen === oldGen ? chunkCount(n) : 0
        await removeChunks(root, name, keep, chunkCount(prev.count), oldGen)
      }
    }
  }
  await saveKv(ACTIVE, name)
  return store
}

async function loadAll(info: DatasetInfo): Promise<Bar[] | null> {
  if (info.store === 'opfs') {
    const root = await opfsRoot()
    if (!root) return null
    if (info.chunk) {
      return info.count === 0
        ? []
        : readChunks(root, info.name, 0, chunkCount(info.count) - 1, !!info.enc, info.gen)
    }
    const file = await (await root.getFileHandle(fileOf(info.name))).getFile()
    return unpack(new Float64Array(await file.arrayBuffer()))
  }
  const rows = await loadKv<Float64Array | null>(rowsKey(info.name), null)
  return rows ? unpack(rows) : null
}

/** Bytes stored per dataset: real OPFS file sizes (chunks or legacy file), count x 48 bytes estimate for IndexedDB rows. */
export function datasetSizes(): Promise<Record<string, number>> {
  return serialized(async () => {
    const out: Record<string, number> = {}
    const root = await opfsRoot()
    for (const info of await listDatasets()) {
      let bytes = info.count * COLS * 8
      if (info.store === 'opfs' && root) {
        try {
          let sum = 0
          if (info.chunk) {
            for (let k = 0; k < chunkCount(info.count); k++) {
              const f = await (
                await root.getFileHandle(chunkFile(info.name, k, info.gen))
              ).getFile()
              sum += f.size
            }
          } else {
            sum = (await (await root.getFileHandle(fileOf(info.name))).getFile()).size
          }
          bytes = sum
        } catch {
          // files missing: keep the estimate
        }
      }
      out[info.name] = bytes
    }
    return out
  })
}

// Reads share the write queue, so a rewrite never removes files under a reader.
export function loadDataset(name?: string): Promise<{ name: string; bars: Bar[] } | null> {
  return serialized(() => loadDatasetNow(name))
}

async function loadDatasetNow(name?: string): Promise<{ name: string; bars: Bar[] } | null> {
  const target = name ?? (await getActiveDataset())
  if (!target) return null
  const info = (await listDatasets()).find((d) => d.name === target)
  if (!info) return null
  try {
    const bars = await loadAll(info)
    return bars ? { name: target, bars } : null
  } catch {
    return null
  }
}

export interface DatasetWindow {
  name: string
  bars: Bar[]
  // index of bars[0] in the full dataset; total = full bar count
  start: number
  total: number
}

/** Newest ~maxBars bars (chunk aligned). Legacy/idb datasets load whole and slice. */
export function loadDatasetTail(name: string, maxBars: number): Promise<DatasetWindow | null> {
  return serialized(() => loadDatasetTailNow(name, maxBars))
}

async function loadDatasetTailNow(name: string, maxBars: number): Promise<DatasetWindow | null> {
  const info = (await listDatasets()).find((d) => d.name === name)
  if (!info) return null
  try {
    const root = info.store === 'opfs' ? await opfsRoot() : null
    if (root && info.chunk && info.count > 0) {
      const k0 = Math.floor(Math.max(0, info.count - maxBars) / CHUNK)
      const k1 = chunkCount(info.count) - 1
      const bars = await readChunks(root, name, k0, k1, !!info.enc, info.gen)
      return { name, bars, start: k0 * CHUNK, total: info.count }
    }
    const all = await loadAll(info)
    return all ? { name, bars: all, start: 0, total: info.count } : null
  } catch {
    return null
  }
}

/** Up to maxBars bars immediately before `start`, for panning into older history. */
export function loadDatasetBefore(
  name: string,
  start: number,
  maxBars: number
): Promise<DatasetWindow | null> {
  return serialized(() => loadDatasetBeforeNow(name, start, maxBars))
}

async function loadDatasetBeforeNow(
  name: string,
  start: number,
  maxBars: number
): Promise<DatasetWindow | null> {
  const info = (await listDatasets()).find((d) => d.name === name)
  if (!info || start <= 0) return null
  const from = Math.max(0, start - maxBars)
  try {
    const root = info.store === 'opfs' ? await opfsRoot() : null
    if (root && info.chunk) {
      const k0 = Math.floor(from / CHUNK)
      const k1 = Math.ceil(start / CHUNK) - 1
      const read = await readChunks(root, name, k0, k1, !!info.enc, info.gen)
      const bars = read.slice(from - k0 * CHUNK, start - k0 * CHUNK)
      return { name, bars, start: from, total: info.count }
    }
    const all = await loadAll(info)
    return all ? { name, bars: all.slice(from, start), start: from, total: info.count } : null
  } catch {
    return null
  }
}

// Incremental writes for the data repository: the UI holds only a window, so a save must never be a full overwrite.
// Both fall back to a full read + saveDatasetNow when the dataset is not a chunked OPFS one (legacy or IndexedDB).
async function chunkedInfo(name: string) {
  const info = (await listDatasets()).find((d) => d.name === name)
  const root = await opfsRoot()
  if (!info || !root || info.store !== 'opfs' || info.chunk !== CHUNK || info.count === 0) {
    return { info, root: null }
  }
  return { info, root }
}

async function writeIndex(info: DatasetInfo): Promise<boolean> {
  const list = (await listDatasets()).filter((d) => d.name !== info.name)
  list.push(info)
  return saveKv(INDEX, list)
}

/** Adds bars after the stored ones (equal times are replaced). Rewrites only the last chunk and new chunks. */
export function appendBars(name: string, incoming: Bar[]): Promise<void> {
  return serialized(() => appendBarsNow(name, incoming))
}

async function appendBarsNow(name: string, incoming: Bar[]): Promise<void> {
  if (incoming.length === 0) return
  const { info, root } = await chunkedInfo(name)
  // a dropped dataset is not recreated from a few live bars
  if (!info) return
  const full = async () => {
    // never overwrite a dataset that could not be read
    const all = await loadAll(info)
    if (all) await saveDatasetNow(name, mergeBars(all, incoming, 'merge'), false)
  }
  if (!root) return full()
  const enc = !!info.enc
  const k0 = chunkCount(info.count) - 1
  const tail = await readChunks(root, name, k0, k0, enc, info.gen)
  if (incoming[0].time < tail[0].time) return full()
  const merged = mergeBars(tail, incoming, 'merge')
  if (enc && !canEncode(merged, 0, merged.length)) return full()
  for (let j = 0; j * CHUNK < merged.length; j++) {
    const to = Math.min(merged.length, (j + 1) * CHUNK)
    await writeChunk(root, name, k0 + j, info.gen ?? 0, merged, j * CHUNK, to, enc)
  }
  await writeIndex({
    ...info,
    count: k0 * CHUNK + merged.length,
    last: merged[merged.length - 1].time,
    sig: undefined,
    psig: undefined
  })
}

/** Adds bars before the stored ones (bars at or after the first stored bar are ignored). Streams one chunk at a time. */
export function prependBars(name: string, older: Bar[]): Promise<void> {
  return serialized(() => prependBarsNow(name, older))
}

async function prependBarsNow(name: string, olderIn: Bar[]): Promise<void> {
  const { info, root } = await chunkedInfo(name)
  if (!info) return
  const older = olderIn.filter((b) => b.time < (info.first ?? Infinity))
  if (older.length === 0) return
  const enc = !!info.enc
  if (!root || (enc && !canEncode(older, 0, older.length))) {
    const all = await loadAll(info)
    if (all) await saveDatasetNow(name, mergeBars(all, older, 'merge'), false)
    return
  }
  // every chunk shifts, so the result goes to new files; the old ones stay valid until the index flips
  const oldChunks = chunkCount(info.count)
  const gen = info.gen ?? 0
  let carry = older
  let out = 0
  for (let k = 0; k < oldChunks; k++) {
    carry = carry.concat(await readChunks(root, name, k, k, enc, gen))
    while (carry.length >= CHUNK) {
      await writeChunk(root, name, out++, gen + 1, carry, 0, CHUNK, enc)
      carry = carry.slice(CHUNK)
    }
  }
  const count = out * CHUNK + carry.length
  if (carry.length > 0) await writeChunk(root, name, out, gen + 1, carry, 0, carry.length, enc)
  const committed = await writeIndex({
    ...info,
    gen: gen + 1,
    count,
    first: older[0].time,
    sig: undefined,
    psig: undefined
  })
  if (committed) await removeChunks(root, name, 0, oldChunks, gen)
}

async function deleteDatasetNow(name: string): Promise<void> {
  const info = (await listDatasets()).find((d) => d.name === name)
  const list = (await listDatasets()).filter((d) => d.name !== name)
  await saveKv(INDEX, list)
  await saveKv(rowsKey(name), null)
  if ((await getActiveDataset()) === name) await saveKv(ACTIVE, list[0]?.name ?? null)
  const root = await opfsRoot()
  if (!root) return
  if (info?.chunk) await removeChunks(root, name, 0, chunkCount(info.count), info.gen ?? 0)
  try {
    await root.removeEntry(fileOf(name))
  } catch {
    // already gone
  }
}

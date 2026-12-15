import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { GHOST_BTN, TextField, Toggle } from './Field'
import { SECTION_LABELS, allowedSecs, useSync, usingRest } from '../sync/sync'
import type { Mode, Peer, Sec } from '../sync/sync'
import { useLayouts } from '../chart/layoutManager'
import type { Layout } from '../chart/layoutManager'

export const SYNC_EVENT = 'barsmith:sync'

// same look as the proxy window (ProxySetup.tsx): status card, numbered steps, promises
const muted = 'text-[color:var(--c-muted)]'
const fg = 'text-[color:var(--c-fg)]'
const line = 'border-[color:var(--c-border)]'
const bold = 'font-semibold ' + fg
const primary =
  'h-8 shrink-0 rounded-md bg-[color:var(--c-strong)] px-3 text-xs font-semibold text-[color:var(--c-bg)] hover:bg-[color:var(--c-fg)] disabled:opacity-40'
const ghost = GHOST_BTN + ' !h-8 shrink-0'
const box = (hi?: boolean) => 'rounded-lg border ' + (hi ? 'border-[color:var(--c-accent)]' : line)
const pick = (on: boolean) =>
  'rounded-lg border ' +
  (on
    ? 'border-[color:var(--c-accent)] bg-[color:var(--c-raised)] ' + fg
    : line + ' hover:bg-[color:var(--c-hover2)] ' + muted)

const MODES: { id: Mode; title: string; text: string; icon: string }[] = [
  {
    id: 'all',
    title: 'All',
    text: 'Everything, including broker and API access tokens. An exact copy.',
    icon: 'copy'
  },
  { id: 'public', title: 'Public', text: 'Everything except access tokens.', icon: 'shield-check' },
  {
    id: 'custom',
    title: 'Custom',
    text: 'Choose what to sync. Save the choice as a template.',
    icon: 'settings'
  }
]

const GROUPS: { title: string; secs: Sec[] }[] = [
  { title: 'Chart', secs: ['appearance', 'toolbar', 'templates', 'drawings', 'notes', 'alerts'] },
  { title: 'Library', secs: ['watchlist', 'scripts', 'journal'] },
  { title: 'Trading', secs: ['orders', 'paper'] },
  { title: 'Private', secs: ['credentials'] }
]

const PROMISES: { icon: string; title: string; text: string }[] = [
  { icon: 'cloud-off', title: 'No cloud', text: 'Your own server relays and stores nothing.' },
  { icon: 'shield-check', title: 'You approve', text: 'A device asks before it connects.' },
  { icon: 'eye', title: 'Viewing is safe', text: 'Their layout never replaces yours.' },
  { icon: 'hard-drive', title: 'Local first', text: 'Each device keeps its own copy.' }
]

const ago = (t?: number) => {
  if (!t) return ''
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  return s < 5 ? 'just now' : s < 60 ? s + 's ago' : Math.round(s / 60) + 'm ago'
}

const kindIcon = (name: string) => (/^phone/i.test(name) ? 'smartphone' : 'laptop')

// content only (ids of indicators differ between devices), so a layout both sides hold is recognised
const signature = (l: Layout) =>
  JSON.stringify([
    Object.entries(l.drawings)
      .filter(([, d]) => d.length > 0)
      .sort(([a], [b]) => a.localeCompare(b)),
    l.indicators.map((i) => [i.type, i.params]),
    l.scriptIndicators.map((i) => [i.source, i.inputs])
  ])

const summary = (l: Layout) =>
  Object.values(l.drawings).reduce((n, d) => n + d.length, 0) +
  ' drawings · ' +
  (l.indicators.length + l.scriptIndicators.length) +
  ' indicators'

function Heading({ children }: { children: ReactNode }) {
  return <h3 className={'mb-2 text-sm ' + bold}>{children}</h3>
}

function Avatar({ name, on }: { name: string; on?: boolean }) {
  return (
    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--c-raised)]">
      <Icon name={kindIcon(name)} size={20} />
      {on !== undefined && (
        <span
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-[color:var(--c-bg)]"
          style={{ background: on ? 'var(--c-up)' : 'var(--c-muted)' }}
        />
      )}
    </span>
  )
}

function Address() {
  const [copied, setCopied] = useState(false)
  const url = window.location.origin
  const host = window.location.hostname
  const local = host === 'localhost' || host.startsWith('127.') || host === '[::1]'
  const copy = () => {
    try {
      void navigator.clipboard.writeText(url).then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1200)
      })
    } catch {
      // clipboard blocked (plain http): the address stays selectable
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <p className={muted}>
        Join the same Wi-Fi on your other device and open this address. It appears here by itself.
      </p>
      <div
        className={
          'flex items-center gap-2 rounded-md border bg-[color:var(--c-raised)] py-1 pe-1 ps-2.5 ' +
          line
        }
      >
        <code className={'min-w-0 flex-1 select-all truncate font-mono text-[11px] ' + fg}>
          {url}
        </code>
        <button
          type="button"
          title="Copy"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-[color:var(--c-border)]"
          onClick={copy}
        >
          <Icon
            name={copied ? 'check' : 'copy'}
            size={13}
            style={copied ? { color: 'var(--c-up)' } : undefined}
          />
        </button>
      </div>
      {local && (
        <p className="text-[11px] text-[color:var(--c-warn)]">
          This address only works on this device. Use the Network line printed by pnpm dev:lan.
        </p>
      )}
    </div>
  )
}

/** What the other device has open: its current layout first; layouts identical to ours are not listed as theirs. */
function PeerLayouts({ peer, close }: { peer: Peer; close: () => void }) {
  const s = useSync()
  useLayouts((x) => x.list)
  useLayouts((x) => x.active)
  const t = s.theirs[peer.id]
  if (!t || t === 'loading')
    return <p className={'px-3 py-2.5 ' + muted}>Looking at {peer.name}...</p>
  const own = useLayouts.getState().exportState().list
  const mine = new Map(own.filter((l) => !l.origin).map((l) => [signature(l), l]))
  const rows = t.list
    .map((l, i) => ({ l, i, same: mine.get(signature(l)), now: i === t.active }))
    .filter((r) => r.now || !r.same)
    .sort((a, b) => Number(b.now) - Number(a.now))
  return (
    <div className="flex flex-col">
      {t.yours && (
        <p className={'flex items-center gap-2 px-3 py-2.5 ' + muted}>
          <Icon name="eye" size={14} />
          Viewing your layout
        </p>
      )}
      {rows.map(({ l, i, same, now }) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className={'truncate ' + bold}>{l.name}</span>
              {now && (
                <span className="shrink-0 rounded-full border border-[color:var(--c-accent)] px-1.5 text-[10px] text-[color:var(--c-accent)]">
                  Open there
                </span>
              )}
            </span>
            <span className={'block truncate text-[11px] ' + muted}>
              {now && t.symbol ? t.symbol + ' · ' : ''}
              {same ? 'Same as your ' + same.name : summary(l)}
            </span>
          </span>
          <button
            type="button"
            className={ghost}
            onClick={() => {
              if (same) useLayouts.getState().switchTo(same.id)
              else s.openLayout(peer.id, i)
              close()
            }}
          >
            View
          </button>
        </div>
      ))}
      {rows.length === 0 && !t.yours && (
        <p className={'px-3 py-2.5 ' + muted}>Nothing different from your layouts.</p>
      )}
    </div>
  )
}

/** Other servers on the network are found by themselves; the 6-character code is offered only when that takes long. */
function ServerAddress() {
  const f = useSync((s) => s.finder)
  const connect = useSync((s) => s.connect)
  const enableLan = useSync((s) => s.enableLan)
  const online = useSync((s) => s.online)
  const [code, setCode] = useState('')
  const [slow, setSlow] = useState(false)
  const found = f.auto.length + f.linked.length > 0
  useEffect(() => {
    if (found) return undefined
    const t = window.setTimeout(() => setSlow(true), 10000)
    return () => window.clearTimeout(t)
  }, [found])
  const ok = /^[0-9A-Za-z]{6}/.test(code.trim()) && code.trim().length === 6
  const submit = () => {
    if (!ok) return
    connect(code.trim().toUpperCase(), true)
    setCode('')
  }
  const typing = slow && !found && !f.lan
  return (
    <div className={'mb-2 p-3 ' + box(found)}>
      <span className={'block ' + bold}>Other servers on this network</span>
      <span className={'mb-2 block text-[11px] ' + muted}>
        {found
          ? 'Linked automatically. The devices of those servers are listed here.'
          : typing
            ? 'Nothing found yet. ' +
              (f.codes.length > 0 ? 'Code of this device: ' + f.codes.join(' or ') + '. ' : '') +
              'Type the code shown on the other device. Both run the server on the same network.'
            : f.lan
              ? 'This server only listens on this device. Discover opens it to the local network and looks for other devices.'
              : 'Looking for other devices on this network...'}
      </span>
      {f.addrs.length > 0 && (
        <div className="mb-2 flex flex-col gap-1">
          <span className={'text-[11px] ' + muted}>
            This device on the network (open on the other device):
          </span>
          {f.addrs.map((a) => (
            <code key={a} className={'select-all font-mono text-[11px] ' + fg}>
              {'http://' + a}
            </code>
          ))}
        </div>
      )}
      {f.lan && (
        <button type="button" className={primary} onClick={enableLan}>
          Discover devices
        </button>
      )}
      {typing && (
        <div className="flex items-center gap-2">
          <input
            className={
              'h-8 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-xs uppercase ' +
              line +
              ' ' +
              fg
            }
            value={code}
            maxLength={6}
            placeholder="6-character code"
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
          />
          <button type="button" className={primary} disabled={!online || !ok} onClick={submit}>
            Connect
          </button>
        </div>
      )}
      {f.auto.map((c) => (
        <div key={'a' + c} className={'mt-2 flex items-center gap-2 text-xs ' + fg}>
          <span className="min-w-0 flex-1 truncate">{c}</span>
          <span className={muted}>found automatically</span>
        </div>
      ))}
      {f.linked.map((c) => (
        <div key={c} className={'mt-2 flex items-center gap-2 text-xs ' + fg}>
          <span className="min-w-0 flex-1 truncate">{c}</span>
          <button type="button" className={ghost} onClick={() => connect(c, false)}>
            Disconnect
          </button>
        </div>
      ))}
    </div>
  )
}

/** Our own layouts, and which connected devices are viewing each of them. */
function YourLayouts() {
  const s = useSync()
  useLayouts((x) => x.list)
  useLayouts((x) => x.active)
  const all = useLayouts.getState().exportState()
  const own = all.list.filter((l) => !l.origin)
  const viewers = (l: Layout) =>
    s.peers.filter((p) => {
      const t = s.theirs[p.id]
      return (
        s.links.includes(p.id) &&
        t !== undefined &&
        t !== 'loading' &&
        t.viewing !== '' &&
        (t.viewing === l.sid || t.viewing === l.id)
      )
    })
  if (s.links.length === 0 || own.length === 0) return null
  return (
    <div>
      <Heading>Your layouts</Heading>
      <div className={'flex flex-col ' + box()}>
        {own.map((l, i) => {
          const v = viewers(l)
          return (
            <div
              key={l.id}
              className={'flex items-center gap-3 px-3 py-2 ' + (i > 0 ? 'border-t ' + line : '')}
            >
              <span className="min-w-0 flex-1">
                <span className={'block truncate ' + bold}>{l.name}</span>
                <span className={'block truncate text-[11px] ' + muted}>{summary(l)}</span>
              </span>
              <span className={'shrink-0 text-[11px] ' + muted}>
                {v.length > 0 ? 'Viewed by ' + v.map((p) => p.name).join(', ') : 'Not viewed'}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Devices({ close }: { close: () => void }) {
  const s = useSync()
  const [open, setOpen] = useState<string>()
  const liveIds = s.peers
    .filter((p) => s.links.includes(p.id) && s.sharing && p.sharing)
    .map((p) => p.id)
    .join(',')
  // keeps "Viewing now" current while the dialog is open
  useEffect(() => {
    if (!liveIds) return
    const run = () => {
      for (const id of liveIds.split(',')) useSync.getState().fetchLayouts(id)
    }
    run()
    const timer = window.setInterval(run, usingRest() ? 30000 : 4000)
    return () => window.clearInterval(timer)
  }, [liveIds])
  if (s.peers.length === 0) return <Address />
  return (
    <div className="flex flex-col gap-2">
      {s.peers.map((p) => {
        const linked = s.links.includes(p.id)
        const asked = s.asked.includes(p.id)
        const mode = (s.per[p.id] ?? s).mode
        const live = linked && s.sharing && p.sharing
        const status = live
          ? 'Syncing' + (s.last[p.id] ? ' · updated ' + ago(s.last[p.id]) : '')
          : linked
            ? !s.sharing
              ? 'Connected. Turn Sync on here to start.'
              : 'Connected. Waiting for them to turn Sync on.'
            : asked
              ? 'Waiting for them to allow'
              : 'Not connected'
        return (
          <div key={p.id} className={box(live)}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
              <Avatar name={p.name} on={live} />
              <span className="min-w-[120px] flex-1">
                <span className={'block truncate text-sm ' + bold}>{p.name}</span>
                <span className={'block text-[11px] ' + muted}>
                  #{p.id.slice(0, 6)} · {status}
                </span>
              </span>
              {linked ? (
                <>
                  <button
                    type="button"
                    aria-expanded={open === p.id}
                    className={ghost + ' inline-flex items-center gap-1 whitespace-nowrap'}
                    onClick={() => setOpen(open === p.id ? undefined : p.id)}
                  >
                    <Icon name="settings" size={13} />
                    <span className="capitalize">{mode}</span>
                  </button>
                  <button type="button" className={ghost} onClick={() => s.unlink(p.id)}>
                    Disconnect
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={primary}
                  disabled={asked}
                  onClick={() => s.request(p.id)}
                >
                  {asked ? 'Waiting...' : 'Connect'}
                </button>
              )}
            </div>
            {linked && open === p.id && (
              <div className={'border-t ' + line}>
                <PeerSettings peer={p.id} />
              </div>
            )}
            {live && (
              <div className={'border-t ' + line}>
                <PeerLayouts peer={p} close={close} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** What this one connection syncs: its own mode and sections, kept per device. */
function PeerSettings({ peer }: { peer: string }) {
  const s = useSync()
  const [name, setName] = useState('')
  const own = s.per[peer]
  const { mode, custom } = own ?? s
  const same = (a: Sec[], b: Sec[]) => a.length === b.length && a.every((x) => b.includes(x))
  const save = () => {
    if (!name.trim() || custom.length === 0) return
    s.savePreset(name, peer)
    setName('')
  }
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <span className={'flex-1 text-[10px] font-semibold uppercase tracking-wide ' + muted}>
          Sync with this device
        </span>
        {own && (
          <button type="button" className={ghost} onClick={() => s.resetPeer(peer)}>
            Use default
          </button>
        )}
      </div>
      <div className="flex gap-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => s.setMode(m.id, peer)}
            className={
              pick(mode === m.id) +
              ' flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-semibold'
            }
          >
            <Icon name={m.icon} size={16} />
            {m.title}
          </button>
        ))}
      </div>
      <p className={muted}>{MODES.find((m) => m.id === mode)?.text}</p>
      {mode === 'all' && allowedSecs(peer).has('credentials') && (
        <p className="text-[11px] text-[color:var(--c-warn)]">
          Access tokens cross your local network without encryption. Use All only between devices
          you trust.
        </p>
      )}
      {mode === 'custom' && (
        <div className="flex flex-col gap-3">
          {s.presets.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {s.presets.map((p) => (
                <span key={p.id} className={'flex items-center ' + pick(same(p.secs, custom))}>
                  <button
                    type="button"
                    className={'py-1 ps-2.5 pe-1.5 ' + bold}
                    onClick={() => s.applyPreset(p.id, peer)}
                  >
                    {p.name}
                  </button>
                  <button
                    type="button"
                    aria-label={'Delete template ' + p.name}
                    className={'py-1 pe-2 ps-1 hover:text-[color:var(--c-down)] ' + muted}
                    onClick={() => s.deletePreset(p.id)}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {GROUPS.map((g) => (
            <div key={g.title}>
              <div className={'mb-1 text-[10px] font-semibold uppercase tracking-wide ' + muted}>
                {g.title}
              </div>
              <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
                {g.secs.map((k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2 py-1">
                    <input
                      type="checkbox"
                      checked={custom.includes(k)}
                      onChange={() => s.toggleSec(k, peer)}
                      className="op-check"
                    />
                    <span className="flex-1">{SECTION_LABELS[k]}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <TextField
              dense
              className="min-w-0 flex-1"
              placeholder="Template name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save()
              }}
            />
            <button
              type="button"
              className={ghost}
              disabled={!name.trim() || custom.length === 0}
              onClick={save}
            >
              Save template
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Synced edits, newest first: which device (by id) changed what. */
function Changes() {
  const log = useSync((s) => s.log)
  const me = useSync((s) => s.me.id)
  if (log.length === 0) return <p className={muted}>No changes synced yet.</p>
  return (
    <ul className={'max-h-40 overflow-auto px-3 py-1 ' + box()}>
      {log.map((c) => (
        <li key={c.cid + c.by} title={'Change ' + c.cid} className="flex items-center gap-2 py-1">
          <span className={'shrink-0 ' + bold}>{c.by === me ? 'You' : c.name}</span>
          <span className={'shrink-0 font-mono text-[10px] ' + muted}>#{c.by.slice(0, 6)}</span>
          <span className="min-w-0 flex-1 truncate">{SECTION_LABELS[c.sec]}</span>
          <span className={'shrink-0 text-[11px] ' + muted}>{ago(c.at)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Device sync dialog, one page: this device, link requests, devices (each connection has its own sync settings and layouts), recent changes. */
export function SyncDialog() {
  const [open, setOpen] = useState(false)
  const [choosing, setChoosing] = useState<string>()
  const s = useSync()
  useEffect(() => {
    const on = () => setOpen(true)
    window.addEventListener(SYNC_EVENT, on)
    return () => window.removeEventListener(SYNC_EVENT, on)
  }, [])
  // a link request from another device opens the dialog by itself
  useEffect(() => {
    if (s.pending.length > 0) setOpen(true)
  }, [s.pending.length])
  if (!open) return null
  const close = () => setOpen(false)
  const status = !s.hub
    ? 'No sync hub on this server. Start with pnpm dev:lan or pnpm preview:lan.'
    : s.elsewhere
      ? 'Sync is running in another tab of this browser'
      : !s.online
        ? 'Connecting...'
        : !s.sharing
          ? 'Sync is off'
          : s.peers.length === 0
            ? 'Waiting for another device'
            : s.peers.length + (s.peers.length === 1 ? ' device found' : ' devices found')
  return (
    <Modal
      title="Sync devices"
      growOnly
      onClose={close}
      width="w-[460px]"
      align="center"
      onOk={close}
      okLabel="Close"
    >
      <div className={'flex flex-col gap-5 text-xs max-md:gap-3 ' + fg}>
        <div className={'flex items-center gap-3 p-3 ' + box()}>
          <Avatar name={s.me.name} on={s.hub && s.online && s.sharing} />
          <div className="min-w-0 flex-1">
            <TextField
              dense
              aria-label="This device name"
              value={s.me.name}
              onChange={(e) => s.setName(e.target.value)}
            />
            <div className={'mt-1 text-[11px] ' + muted}>
              #{s.me.id.slice(0, 6)} · {status}
            </div>
          </div>
          <Toggle on={s.sharing} onChange={s.setSharing} label="Sync" />
        </div>

        {s.pending.map((p) => (
          <div key={p.id} className={box(true)}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
              <Avatar name={p.name} />
              <span className="min-w-[120px] flex-1">
                <b className={bold}>{p.name}</b> wants to connect
              </span>
              <button
                type="button"
                className={ghost}
                onClick={() => {
                  setChoosing(undefined)
                  s.decline(p.id)
                }}
              >
                No
              </button>
              {choosing !== p.id && (
                <button type="button" className={primary} onClick={() => setChoosing(p.id)}>
                  Allow
                </button>
              )}
            </div>
            {choosing === p.id && (
              <div className={'border-t ' + line}>
                <PeerSettings peer={p.id} />
                <div className="flex justify-end gap-2 px-3 pb-3">
                  <button type="button" className={ghost} onClick={() => setChoosing(undefined)}>
                    Back
                  </button>
                  <button
                    type="button"
                    className={primary}
                    onClick={() => {
                      setChoosing(undefined)
                      s.accept(p.id)
                    }}
                  >
                    Allow and sync
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}

        <div>
          <Heading>{s.peers.length === 0 ? 'Add your other device' : 'Devices'}</Heading>
          <ServerAddress />
          <Devices close={close} />
        </div>

        <YourLayouts />

        <div>
          <Heading>Recent changes</Heading>
          <Changes />
        </div>

        <div className={'grid grid-cols-2 gap-x-4 gap-y-2 p-3 ' + box()}>
          {PROMISES.map((p) => (
            <div key={p.title} className="flex items-start gap-2">
              <Icon
                name={p.icon}
                size={14}
                className="mt-0.5 shrink-0 text-[color:var(--c-accent)]"
              />
              <div className="min-w-0">
                <div className={bold}>{p.title}</div>
                <div className={'text-[11px] leading-4 ' + muted}>{p.text}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

import { create } from 'zustand'
import {
  disconnectApi,
  getCredential,
  hasCredential,
  naviaAccount,
  naviaName,
  onCredentialChange,
  setCredential,
  upstoxCaps
} from '@barsmith/data-adapters'
import { loadKv, saveKv } from '../data/storage'
import { BROKER_NAMES, brokerUsable, useTrading } from './trading'
import type { Broker } from './trading'

// Several logins of the same broker. The api layer keeps one credential per provider (the 'slots'); every login seen
// there is saved here as an account, and switching copies the saved credentials back into the slots, so the rest of
// the app (shared cache, cash, broker layer) keeps reading one active login per broker and drops its caches on change.
const KEY = 'brokerAccounts'
const SLOTS: Record<Broker, string[]> = {
  upstox: ['upstox', 'upstox:caps'],
  navia: ['navia', 'navia:account', 'navia:apikey']
}

export interface BrokerAccount {
  id: string
  broker: Broker
  // client code of the login (Navia), '' when the broker has none
  ident: string
  label: string
  creds: Record<string, string>
}

interface State {
  accounts: BrokerAccount[]
  loaded: boolean
  switchTo: (id: string) => void
  remove: (id: string) => void
}

/** True when this saved account is the login the broker slot holds now. */
export const isCurrent = (a: BrokerAccount): boolean =>
  hasCredential(a.broker) && getCredential(a.broker) === a.creds[a.broker]

function save(accounts: BrokerAccount[]): void {
  useBrokerAccounts.setState({ accounts })
  void saveKv(KEY, accounts)
}

export const useBrokerAccounts = create<State>((set, get) => ({
  accounts: [],
  loaded: false,
  switchTo: (id) => {
    const a = get().accounts.find((x) => x.id === id)
    if (!a) return
    for (const k of SLOTS[a.broker]) setCredential(k, a.creds[k] ?? null)
    useTrading.getState().setBroker(a.broker)
  },
  remove: (id) => {
    const a = get().accounts.find((x) => x.id === id)
    if (!a) return
    const current = isCurrent(a)
    save(get().accounts.filter((x) => x.id !== id))
    if (current) void disconnectApi(a.broker)
  }
}))

const identOf = (b: Broker): string =>
  b === 'navia' ? (naviaAccount()?.uid ?? '') : (upstoxCaps()?.id ?? '')

function snapshot(b: Broker): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of SLOTS[b]) {
    const v = getCredential(k)
    if (v) out[k] = v
  }
  return out
}

function labelOf(b: Broker, ident: string, all: BrokerAccount[]): string {
  const who = b === 'upstox' ? upstoxCaps()?.name : naviaName()
  if (who) return who
  if (ident) return BROKER_NAMES[b] + ' ' + ident
  const n = all.filter((a) => a.broker === b).length
  return BROKER_NAMES[b] + (n > 0 ? ' ' + (n + 1) : '')
}

// saves every usable login that is not saved yet (a data-only Upstox token never is)
function capture(): void {
  const s = useBrokerAccounts.getState()
  if (!s.loaded) return
  let accounts = s.accounts
  let changed = false
  // an Upstox login is an account only when its stored capabilities say so
  const full = (a: BrokerAccount): boolean => {
    if (a.broker !== 'upstox') return true
    try {
      return JSON.parse(a.creds['upstox:caps'] ?? 'null')?.portfolio === true
    } catch {
      return false
    }
  }
  const kept = accounts.filter(full)
  if (kept.length !== accounts.length) {
    accounts = kept
    changed = true
  }
  for (const b of Object.keys(SLOTS) as Broker[]) {
    if (!brokerUsable(b)) continue
    const token = getCredential(b)
    if (!token || accounts.some((a) => a.broker === b && a.creds[b] === token)) continue
    const ident = identOf(b)
    const creds = snapshot(b)
    const i = ident ? accounts.findIndex((a) => a.broker === b && a.ident === ident) : -1
    accounts =
      i >= 0
        ? accounts.map((a, j) => (j === i ? { ...a, creds } : a))
        : [
            ...accounts,
            {
              id: Date.now().toString(36) + b,
              broker: b,
              ident,
              label: labelOf(b, ident, accounts),
              creds
            }
          ]
    changed = true
  }
  if (changed) save(accounts)
}

/** Log out of every broker: the logins that are active now are forgotten too. */
export function logoutBrokerAccounts(): void {
  const s = useBrokerAccounts.getState()
  save(s.accounts.filter((a) => !isCurrent(a)))
  for (const b of Object.keys(SLOTS) as Broker[]) if (hasCredential(b)) void disconnectApi(b)
}

// a connect flow changes the credential several times: look once it settled
let timer: ReturnType<typeof setTimeout> | undefined
onCredentialChange(() => {
  clearTimeout(timer)
  timer = setTimeout(capture, 1500)
})

void (async () => {
  const accounts = await loadKv<BrokerAccount[]>(KEY, [])
  useBrokerAccounts.setState({ accounts: Array.isArray(accounts) ? accounts : [], loaded: true })
  capture()
})()

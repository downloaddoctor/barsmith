import { apiJson, getCredential, registerApi, setCredential } from '../api'
import type { ApiEndpoint } from '../api'

// Navia broker API (Postman collection 'API Collection' + https://api.navia.co.in/). Every call is
// POST <base>/?Activity=<Name> with a JSON body and headers Module and Source. AuthToken is 'DEFAULT' before login and
// the session token (susertoken) after it: the 'DEFAULT' fallback is an api header, the stored credential overrides it.
// The collection has account, order and market-watch calls but no candle, quote or WebSocket endpoint, so this is not a
// DataProvider yet (no PROVIDERS entry); the chart and symbol list are unchanged.
// Only the session token is stored (setCredential('navia', token)), never uid, password or OTP.
const ACTIVITIES = [
  'SendOTP',
  'Login',
  'CheckLogin',
  'Holdings',
  'OrderBook',
  'PositionBook',
  'TradeBook',
  'GetOrderMargin',
  'PlaceOrder',
  'ProductConversion',
  'ModifyOrder',
  'CancelOrder',
  'Limits',
  'ActivityOrderBook',
  'GetLastOrderStatus',
  'GetLastAMOOrderStatus',
  'SingleOrdHist',
  'GetSecurityInfo',
  'GetMTFBasket',
  'GetAPIKeys',
  'CreateAPIKey',
  'GetMarketWatchNames',
  'GetMarketWatchSymbolList',
  'CreateMarketWatch',
  'DeleteMarketWatch',
  'AddMarketWatchSymbols',
  'DeleteMarketWatchSymbol',
  'GetUserInfo',
  'Logout'
]
// calls made before a session exists never send the stored token
const PRE_LOGIN = new Set(['SendOTP', 'Login'])

// per the collection these use Module: DEFAULT (the api header); every other activity uses OrderService
const DEFAULT_MODULE = new Set(['SendOTP', 'Login', 'GetUserInfo', 'Logout'])

const endpoints: Record<string, ApiEndpoint> = {}
for (const a of ACTIVITIES) {
  endpoints[a] = {
    method: 'POST',
    path: '/?Activity=' + a,
    auth: PRE_LOGIN.has(a) ? false : undefined,
    headers: DEFAULT_MODULE.has(a) ? undefined : { module: 'OrderService' }
  }
}

registerApi({
  id: 'navia',
  base: 'https://naviaapt.navia.co.in:9003',
  auth: { type: 'header', name: 'AuthToken' },
  headers: { module: 'DEFAULT', source: 'WEB', authtoken: 'DEFAULT' },
  endpoints,
  name: 'Navia',
  connect: {
    steps: [
      {
        title: 'Sign in',
        hint: 'Navia sends a one-time code to your registered mobile and email. With an authenticator app (TOTP), fill its code below and log in directly.',
        fields: [
          { name: 'uid', label: 'Client code' },
          { name: 'pwd', label: 'Password', type: 'password' },
          {
            name: 'totp',
            label: 'Authenticator code (TOTP, optional)',
            type: 'otp',
            optional: true
          },
          { name: 'apikey', label: 'API key (optional)', type: 'password', optional: true }
        ],
        submit: 'Continue',
        run: async (v) => {
          // left empty = keep the key stored earlier
          const key = v.apikey?.trim()
          if (key) naviaSetApiKey(key)
          const totp = v.totp?.trim()
          // TOTP: the authenticator code goes in the same Login call as the SMS/email OTP, no SendOTP needed
          if (totp) {
            await naviaLogin(v.uid, v.pwd, totp)
            return ''
          }
          return naviaSendOtp(v.uid, v.pwd)
        },
        skipRest: (v) => !!v.totp?.trim()
      },
      {
        title: 'Enter the OTP',
        fields: [{ name: 'otp', label: 'OTP (SMS/email, or authenticator code)', type: 'otp' }],
        submit: 'Log in',
        run: (v) => naviaLogin(v.uid, v.pwd, v.otp)
      }
    ],
    disconnect: naviaLogout
  }
})

interface NaviaReply {
  Status?: string
  Message?: string
  ResponceDataObject?: { susertoken?: string; uid?: string; Clients?: string[] } | null
}

/** Calls any Navia activity by name (see ACTIVITIES), e.g. naviaCall('Holdings', { uid, actid }). */
export async function naviaCall<T = NaviaReply>(
  activity: string,
  body: Record<string, unknown> = {}
): Promise<T> {
  // every call except SendOTP sends an APIKey header in the collection; set it once with naviaSetApiKey
  const key = activity === 'SendOTP' ? null : getCredential(API_KEY)
  return apiJson<T>('navia', activity, { body, headers: key ? { apikey: key } : undefined })
}

const API_KEY = 'navia:apikey'

/** Stores (or with null clears) the APIKey header value used by Navia calls. Plain text in localStorage. */
export function naviaSetApiKey(key: string | null): void {
  setCredential(API_KEY, key)
}

export interface NaviaOrder {
  uid: string
  actid: string
  exch: string
  tsym: string
  qty: number | string
  trantype: 'Buy' | 'Sell'
  prc: number | string
  prd: string
  prctyp: string
  [k: string]: unknown
}

// Fields below were taken from the collection's PlaceOrder example; the defaults are the example's values.
export function naviaPlaceOrder(o: NaviaOrder) {
  return naviaCall('PlaceOrder', {
    norenordno: '0',
    segment: 'CUR',
    trgprc: '0',
    dscqty: 0,
    mkt_protection: '0',
    ret: 'DAY',
    remarks: '',
    ordersource: 'Web',
    bpprc: '0',
    blprc: '0',
    trailprc: '0',
    cl_ord_id: '',
    ext_remarks: '',
    tsym2: '',
    trantype2: '',
    qty2: '0',
    prc2: '0',
    tsym3: '0',
    trantype3: '',
    qty3: '0',
    prc3: '0',
    algo_id: '0',
    naic_code: '0',
    snonum: '0',
    filshares: '0',
    rorgqty: '0',
    orgtrgprc: '0',
    ...o
  })
}

export function naviaOrderMargin(o: NaviaOrder) {
  return naviaCall('GetOrderMargin', {
    ordno: '0',
    trgprc: '0',
    dscqty: '0',
    ordersource: 'Web',
    blprc: '0',
    filshares: '0',
    rorgqty: '0',
    orgtrgprc: '0',
    snonum: '0',
    ...o
  })
}

export interface NaviaAccount {
  uid: string
  actid: string
}

export interface NaviaOrderRef extends NaviaAccount {
  ordno: string
  cl_ord_id: string
}

export interface NaviaModifyOrder extends NaviaOrder, NaviaOrderRef {
  segment: string
}

export interface NaviaConversion extends NaviaAccount {
  exch: string
  token: string
  tsym: string
  qty: number | string
  prd: string
  prevprd: string
  trantype: 'Buy' | 'Sell'
  postype: string
}

export const naviaCheckLogin = () => naviaCall('CheckLogin')
export const naviaUserInfo = (actid: string) => naviaCall('GetUserInfo', { actid })
export const naviaHoldings = ({ uid, actid }: NaviaAccount) => naviaCall('Holdings', { uid, actid })
export const naviaOrderBook = ({ uid, actid }: NaviaAccount) =>
  naviaCall('OrderBook', { uid, actid, status: 'order' })
export const naviaPositionBook = ({ uid, actid }: NaviaAccount) =>
  naviaCall('PositionBook', { uid, actid, prd: '' })
export const naviaTradeBook = ({ uid, actid }: NaviaAccount) =>
  naviaCall('TradeBook', { uid, actid, prd: '' })

// seen in the web client HAR (temp/navia-api-doc): funds, order book with activity, last order status, order history, symbol details
export const naviaLimits = ({ uid, actid }: NaviaAccount) => naviaCall('Limits', { uid, actid })
export const naviaActivityOrderBook = ({ uid, actid }: NaviaAccount) =>
  naviaCall('ActivityOrderBook', { uid, actid, prd: '', status: 'ALL' })
export const naviaLastOrderStatus = ({ uid, actid }: NaviaAccount) =>
  naviaCall('GetLastOrderStatus', { uid, actid, prd: '', status: 'ORDER' })
export const naviaLastAmoOrderStatus = ({ uid, actid }: NaviaAccount) =>
  naviaCall('GetLastAMOOrderStatus', { uid, actid, prd: '', status: 'AMO' })
export const naviaOrderHistory = ({ uid, actid, ordno }: NaviaAccount & { ordno: string }) =>
  naviaCall('SingleOrdHist', { uid, actid, ordno })
/** exch e.g. 'NSE' or 'BSE', token the exchange token, e.g. { exch: 'BSE', token: '542649' }. */
export const naviaSecurityInfo = (exch: string, token: string) =>
  naviaCall('GetSecurityInfo', { exch, token })
export const naviaMtfBasket = () => naviaCall('GetMTFBasket')

export const naviaModifyOrder = (o: NaviaModifyOrder) =>
  naviaCall('ModifyOrder', {
    trgprc: '0',
    dscqty: 0,
    ret: '',
    mkt_protection: '0',
    bpprc: '0',
    blprc: '0',
    trailprc: '0',
    ext_remarks: '',
    orderactivity: 2,
    ordersource: 'Web',
    ...o
  })
export const naviaCancelOrder = ({ uid, actid, ordno, cl_ord_id }: NaviaOrderRef) =>
  naviaCall('CancelOrder', { uid, actid, ordno, cl_ord_id, ext_remarks: 'remarks' })
export const naviaConvertProduct = (c: NaviaConversion) =>
  naviaCall('ProductConversion', { ordersource: 'WEB', ...c })

export const naviaWatchlists = () => naviaCall('GetMarketWatchNames')
export const naviaWatchlistSymbols = (uid: string, wlid: string) =>
  naviaCall('GetMarketWatchSymbolList', { uid, wlid: [wlid] })
export const naviaCreateWatchlist = (name: string) =>
  naviaCall('CreateMarketWatch', { MarketWatchName: name })
export const naviaDeleteWatchlist = (id: string) =>
  naviaCall('DeleteMarketWatch', { MarketWatchId: id, IsDeleted: 1 })
/** scrips is 'EXCHANGE|token', e.g. 'NSE|5900'. */
export const naviaAddWatchlistSymbol = (wlid: string, scrips: string) =>
  naviaCall('AddMarketWatchSymbols', { wlid, scrips })
export const naviaDeleteWatchlistSymbol = (wlid: string, scrips: string) =>
  naviaCall('DeleteMarketWatchSymbol', { wlid, scrips })

/** Step 1 of the login: asks Navia to send an OTP to the client's registered mobile and email. */
export async function naviaSendOtp(uid: string, pwd: string): Promise<string> {
  const r = await naviaCall('SendOTP', { uid, pwd })
  if (r.Status !== 'OK') throw new Error(r.Message ?? 'SendOTP failed')
  return r.Message ?? ''
}

/** Step 2: logs in with the OTP and stores the session token for every later Navia call. */
export async function naviaLogin(uid: string, pwd: string, otp: string): Promise<void> {
  const r = await naviaCall('Login', { uid, pwd, otp })
  const d = r.ResponceDataObject
  const token = d?.susertoken
  if (r.Status !== 'OK' || !token) throw new Error(r.Message ?? 'Login failed')
  // account ids are not secrets; the HAR shows actid = the client code in Clients[0]
  setCredential(ACCOUNT_KEY, JSON.stringify({ uid: d?.uid ?? uid, actid: d?.Clients?.[0] ?? uid }))
  setCredential('navia', token)
}

const ACCOUNT_KEY = 'navia:account'

/** uid / actid of the logged-in client (stored by naviaLogin), or null before login. */
export function naviaAccount(): NaviaAccount | null {
  try {
    const a = JSON.parse(getCredential(ACCOUNT_KEY) ?? 'null') as NaviaAccount | null
    return a && a.uid && a.actid ? a : null
  } catch {
    return null
  }
}

// row shapes seen in the PositionBook / Limits replies of the web client HAR
export interface NaviaPosition {
  exch: string
  tsym: string
  token: number
  prd: string
  netqty: number
  netavgprc: number
  daybuyqty: number
  daysellqty: number
  daybuyavgprc: number
  daysellavgprc: number
  lp: number
  rpnl: number
  urmtom: number
  mult: number
  ls: number
  [k: string]: unknown
}

export interface NaviaFunds {
  available: number
  used: number
  remaining: number
}

interface Wrapped<K extends string, V> {
  Status?: string
  Message?: string
  ResponceDataObject?: { [P in K]?: V } | null
}

function unwrap<K extends string, V>(r: Wrapped<K, V>, key: K): V | [] {
  if (r.Status && r.Status.toUpperCase() !== 'OK') throw new Error(r.Message ?? 'Navia error')
  return r.ResponceDataObject?.[key] ?? []
}

/** Today's positions (net and intraday); netqty 0 = closed, its rpnl is the day's realized P&L. */
export async function naviaPositions(): Promise<NaviaPosition[]> {
  const a = naviaAccount()
  if (!a) throw new Error('Navia not logged in')
  const r = await naviaCall<Wrapped<'Positions', NaviaPosition[]>>('PositionBook', {
    ...a,
    prd: ''
  })
  return unwrap(r, 'Positions') as NaviaPosition[]
}

/** Cash margin of the client from the Limits reply (AllMargins[0]). */
export async function naviaFunds(): Promise<NaviaFunds> {
  const a = naviaAccount()
  if (!a) throw new Error('Navia not logged in')
  const r = await naviaCall<Wrapped<'AllMargins', Array<Record<string, number>>>>('Limits', {
    ...a
  })
  const m = (unwrap(r, 'AllMargins') as Array<Record<string, number>>)[0] ?? {}
  return {
    available: m.Cash_Margin_Available ?? 0,
    used: m.UsedMargin ?? 0,
    remaining: m.ReamainingMargin ?? 0
  }
}

export async function naviaLogout(): Promise<void> {
  try {
    await naviaCall('Logout')
  } finally {
    setCredential(ACCOUNT_KEY, null)
    setCredential('navia', null)
  }
}

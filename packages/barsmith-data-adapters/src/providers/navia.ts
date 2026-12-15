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
        hint: 'Navia sends a one-time code to your registered mobile and email.',
        fields: [
          { name: 'uid', label: 'Client code' },
          { name: 'pwd', label: 'Password', type: 'password' },
          { name: 'apikey', label: 'API key (optional)', type: 'password', optional: true }
        ],
        submit: 'Send OTP',
        run: (v) => {
          // left empty = keep the key stored earlier
          const key = v.apikey?.trim()
          if (key) naviaSetApiKey(key)
          return naviaSendOtp(v.uid, v.pwd)
        }
      },
      {
        title: 'Enter the OTP',
        fields: [{ name: 'otp', label: 'OTP', type: 'otp' }],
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
  ResponceDataObject?: { susertoken?: string } | null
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
  naviaCall('PositionBook', { uid, actid })
export const naviaTradeBook = ({ uid, actid }: NaviaAccount) =>
  naviaCall('TradeBook', { uid, actid })

export const naviaModifyOrder = (o: NaviaModifyOrder) =>
  naviaCall('ModifyOrder', { trgprc: '0', dscqty: 0, ret: 'DAY', ordersource: 'Web', ...o })
export const naviaCancelOrder = ({ uid, actid, ordno, cl_ord_id }: NaviaOrderRef) =>
  naviaCall('CancelOrder', { uid, actid, ordno, cl_ord_id })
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
  const token = r.ResponceDataObject?.susertoken
  if (r.Status !== 'OK' || !token) throw new Error(r.Message ?? 'Login failed')
  setCredential('navia', token)
}

export async function naviaLogout(): Promise<void> {
  try {
    await naviaCall('Logout')
  } finally {
    setCredential('navia', null)
  }
}

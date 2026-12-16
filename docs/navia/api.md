# Navia API (implemented)

Source: `packages/barsmith-data-adapters/src/providers/navia.ts` (API layer), `packages/barsmith-ui/src/trading/naviaData.ts` (account data), `packages/barsmith-ui/src/trading/trading.ts` (order placing).
Basis: the Navia Postman collection plus the web client HARs (kept in `temp/navia-har`, gitignored, they hold real account data).
Status: everything below is covered by format, check:ui, test:arch and test:adapters. Nothing was run against the live API.

## Transport

- Base: `https://naviaapt.navia.co.in:9003`
- Every call is `POST /?Activity=<Name>` with a JSON body.
- Headers: `Module` (`DEFAULT` for SendOTP, Login, GetUserInfo, Logout; `OrderService` for the rest), `Source: WEB`, `AuthToken` (`DEFAULT` before login, the session token `susertoken` after it), `APIKey` (every call except SendOTP, when stored).
- SendOTP and Login never send the stored token.
- Generic call: `naviaCall(activity, body)`.

## Credentials

| Key             | Content                                                                       |
| --------------- | ----------------------------------------------------------------------------- |
| `navia`         | session token (susertoken)                                                    |
| `navia:account` | JSON `{uid, actid}` (not secrets; actid = `Clients[0]`)                       |
| `navia:apikey`  | APIKey header value, set by `naviaSetApiKey(key)`; plain text in localStorage |

Password and OTP are never stored. `naviaLogout()` clears token and account even when the call fails.

## Login flow

1. `naviaSendOtp(uid, pwd)` sends the OTP to the registered mobile and email. Throws when Status is not OK.
2. `naviaLogin(uid, pwd, otp)` stores the token and account.
3. `naviaAccount()` returns `{uid, actid}` or null before login.
4. `naviaLogout()` ends the session.

The connect dialog has these two steps plus an optional API key field (empty keeps the stored key).

Two ways to log in, both end in the same `Login` call (`otp` = SMS/email code or authenticator code):

1. SMS/email OTP: leave the authenticator field empty, press Continue (SendOTP), then enter the OTP (Login).
2. TOTP (authenticator app): fill the authenticator code in step 1; Login is called at once and step 2 is skipped (`ConnectStep.skipRest`).

Unverified: the HARs only show an SMS/email Login (the login reply has `TOTPEnabled: 1`, `IsTOTPSkip: 1`), so sending the authenticator code as `otp` in Login is an assumption.

## Activities

| Activity                 | Helper                            | Body                                                       |
| ------------------------ | --------------------------------- | ---------------------------------------------------------- |
| SendOTP                  | naviaSendOtp                      | uid, pwd                                                   |
| Login                    | naviaLogin                        | uid, pwd, otp                                              |
| CheckLogin               | naviaCheckLogin                   | none                                                       |
| GetUserInfo              | naviaUserInfo                     | actid                                                      |
| Logout                   | naviaLogout                       | none                                                       |
| Holdings                 | naviaHoldings                     | uid, actid                                                 |
| OrderBook                | naviaOrderBook                    | uid, actid, status `order`                                 |
| ActivityOrderBook        | naviaActivityOrderBook            | uid, actid, prd `''`, status `ALL`                         |
| GetLastOrderStatus       | naviaLastOrderStatus              | uid, actid, prd `''`, status `ORDER`                       |
| GetLastAMOOrderStatus    | naviaLastAmoOrderStatus           | uid, actid, prd `''`, status `AMO`                         |
| SingleOrdHist            | naviaOrderHistory                 | uid, actid, ordno                                          |
| PositionBook             | naviaPositionBook, naviaPositions | uid, actid, prd `''`                                       |
| TradeBook                | naviaTradeBook                    | uid, actid, prd `''`                                       |
| Limits                   | naviaLimits, naviaFunds           | uid, actid                                                 |
| GetOrderMargin           | naviaOrderMargin                  | order fields plus defaults                                 |
| PlaceOrder               | naviaPlaceOrder                   | order fields plus defaults                                 |
| ModifyOrder              | naviaModifyOrder                  | order fields, ordno, cl_ord_id, segment; orderactivity `2` |
| CancelOrder              | naviaCancelOrder                  | uid, actid, ordno, cl_ord_id, ext_remarks                  |
| ProductConversion        | naviaConvertProduct               | exch, token, tsym, qty, prd, prevprd, trantype, postype    |
| GetSecurityInfo          | naviaSecurityInfo                 | exch, token                                                |
| GetMTFBasket             | naviaMtfBasket                    | none                                                       |
| GetAPIKeys, CreateAPIKey | naviaCall only                    | none                                                       |
| GetMarketWatchNames      | naviaWatchlists                   | none                                                       |
| GetMarketWatchSymbolList | naviaWatchlistSymbols             | uid, wlid (list)                                           |
| CreateMarketWatch        | naviaCreateWatchlist              | MarketWatchName                                            |
| DeleteMarketWatch        | naviaDeleteWatchlist              | MarketWatchId, IsDeleted `1`                               |
| AddMarketWatchSymbols    | naviaAddWatchlistSymbol           | wlid, scrips (`NSE\|5900` style)                           |
| DeleteMarketWatchSymbol  | naviaDeleteWatchlistSymbol        | wlid, scrips                                               |

## Reply shape

`{Status, Message, ResponceDataObject}`. Status `OK` means success; anything else throws `Message`. Lists live under `ResponceDataObject`: `Positions` (PositionBook), `AllOrders` (ActivityOrderBook), `AllTrades` (TradeBook), `AllMargins` (Limits). The key spelling `ResponceDataObject` is Navia's.

## Typed helpers

- `naviaPositions()` returns `NaviaPosition[]` (exch, tsym, token, prd, netqty, netavgprc, lp, rpnl, urmtom, mult, ls, day buy/sell qty and avg). netqty 0 means closed; its rpnl is the day's realized P&L.
- `naviaFunds()` returns `{available, used, remaining}` from `AllMargins[0]` fields `Cash_Margin_Available`, `UsedMargin`, `ReamainingMargin`.

## App integration

- `useNaviaData()` (naviaData.ts) returns AccountData, refreshed every 10 s while the tab is visible:
  - open positions from PositionBook (netqty not 0, avg netavgprc, ltp lp)
  - pending orders from ActivityOrderBook (not traded, rejected, cancelled or expired), with cancel via CancelOrder
  - closed trades from TradeBook
  - realized P&L is the sum of rpnl
  - balance is `naviaFunds().available` (AccountData.balance); the account panel shows it as Balance in live mode (`--` until loaded or when Limits fails)
- `naviaChartSym(exch, tsym)`: `RVNL-EQ` on NSE becomes `yahoo:RVNL.NS`, on BSE `yahoo:RVNL.BO` (Navia has no chart provider).
- `naviaTarget(sym)`: only `yahoo:<SYM>.NS` maps to NSE `<SYM>-EQ`.
- `tradeKey(sym)`: uses the live broker from `liveBrokerNow()`.
- `placeLive(ticket)` routes to `placeNavia` when the live broker is Navia.
- Live broker: `useTrading.broker` (picked under Real in the account panel switch popup, default Upstox); `pickBroker` falls back to the other broker when the picked one is not connected. Every connected broker is listed under Real.

## placeNavia mapping

| Ticket        | Navia field                          |
| ------------- | ------------------------------------ |
| side BUY/SELL | trantype `Buy`/`Sell`                |
| product I/D   | prd `MIS`/`CNC`                      |
| MARKET        | prctyp `MARKET`, prc `0`             |
| LIMIT         | prctyp `LIMIT`, prc = price          |
| STOP          | prctyp `SL_M`, trgprc = price        |
| fixed         | segment `EQ`, ext_remarks `Barsmith` |

A ticket with stop loss or target is rejected (no bracket support).

## Known limits

- Not tested live. The HAR PlaceOrder used `MARKET` and ModifyOrder used `LMT`. `SL_M` is a guess from `orarr` in the login reply.
- Holdings have no UI (funds show only as the account panel Balance). The HAR Holdings reply was empty, so its row shape is unverified.
- BSE live orders are unsupported (series suffixes vary).
- `liveRows` and `cancelLive` in TradeWidget are Upstox-only; Navia pending orders show only in the account panel.
- No candle, quote or WebSocket endpoint exists in the collection, so Navia is not a DataProvider.

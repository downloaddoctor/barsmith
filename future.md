# Future

- Navia: check the optional API key field in the Providers dialog with a real login.
- Background alerts: sw.js checks only Binance ('binance:<X>USDT' price alerts). Other providers alert only while the page is open; a provider-agnostic background check needs its own fetch path in the service worker.
- Upstox orders: order calls (api-hft.upstox.com) may need a registered static IP. Register it before relying on order placement (endpoints `staticIps` and `updateStaticIps` in providers/upstox.ts).

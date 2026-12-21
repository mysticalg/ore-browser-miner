# ore. — Browser mining, on your terms

A wallet-first, consent-based browser miner with an honest energy-cost calculator.

**Website:** https://mysticalg.github.io/ore-browser-miner/

## What works

- Phantom supplies a Solana public address; Trust Wallet supplies an Ethereum address using EIP-6963 discovery, with legacy provider fallbacks. Manual address entry is available.
- No signing, transaction, spending, private-key, or seed-phrase methods are used.
- Monero RandomX mining runs in browser Web Workers using the bundled RandomX Bonanza runtime. unMineable converts credited mining rewards into SOL or ETH. SOL and ETH are payout assets; they are not directly mined.
- CPU budget is capped at 80% and four light-mode workers, with memory-aware limits. Each worker needs approximately 300 MiB. Thread limits mean the requested percentage is an upper budget, not measured utilization.
- Start requires an explicit CPU/electricity consent checkbox. Stop, withdrawing consent, hiding the tab, leaving the page, or changing wallet accounts ends mining. Consent never survives a session.
- Accepted/rejected shares come from pool responses, not simulated counters. A chart shows measured engine hashrate.
- Optional IP-based region detection, country/state selection, editable power and electricity tariff, energy consumption, daily costs, crypto/fiat conversion, and net-after-electricity projections.
- Reference rates from Ofgem (Great Britain), EIA (US states), and Eurostat (available European countries) include source links, observation period, and retrieval time. Other countries accept a manual tariff. Sources are refreshed by the Pages workflow every six hours; schedules can be delayed by GitHub.
- Coinbase spot prices and the public unMineable simulator are refreshed in the browser. A fresh scheduled yield snapshot is available if the live yield API fails. Missing prices or stale yield never become fake earnings.

## Hosting status and the mining bridge

GitHub Pages hosts the application and its reference data. It cannot run a persistent WebSocket-to-Stratum bridge.

The Node server in `server/` implements the bridge. The public site is configured through `public/runtime.json` to use **`wss://ore-mining-bridge.onrender.com/mine`**. Its readiness endpoint is https://ore-mining-bridge.onrender.com/health. The deployed bridge was verified with a real pool login and RandomX mining job.

The Render service runs on the Free compute plan. It was created from the public Git repository URL with Auto-Deploy off. Later backend changes require **Manual Deploy → Deploy latest commit** in the Render Dashboard. GitHub Pages frontend/data deploys remain automatic. The Dashboard deployment uses `npm ci --include=dev && npm run build`, followed by `npm start`; the configuration template below remains available for separate deployments.

To host a separate bridge, deploy the included `render.yaml` to a Render account, then place the resulting `wss://SERVICE.onrender.com/mine` URL in `public/runtime.json` and commit. The Pages workflow redeploys automatically. Render free services may sleep; the app warms them before connecting. The public server handles messages only; it does not mine on the hosting provider's CPU.

[Deploy the bridge with Render](https://render.com/deploy?repo=https://github.com/mysticalg/ore-browser-miner)

The server connects only to the fixed unMineable RandomX pool using its published TCP Stratum endpoint on port 3333. Public wallet addresses and work travel over TCP on that upstream hop; browser-to-bridge connections use WSS on the public site. It validates wallet logins, restricts browser origins, rate-limits messages, caps connections, and destroys the corresponding pool connection when a visitor disconnects. It never substitutes an owner/donation wallet or adds a referral/dev fee.

## Run locally

Requires Node 22 or later.

```sh
npm ci
npm run update-data
npm run build
npm start
```

Open http://localhost:5188. Local sessions automatically use the bundled local bridge.

For development, run `npm run dev`. To expose the server through an HTTPS reverse proxy, set `HOST=0.0.0.0`, use its assigned `PORT`, and set `ALLOWED_ORIGINS` to the exact frontend origin(s), comma separated. Default bind is localhost; the default allowed public origin is `https://mysticalg.github.io`.

## Economics and privacy

Browsers cannot read wall power. The 25 W default is an editable **assumption**, not a measurement, and it does not automatically track CPU-budget changes. Use the additional wall draw measured by a plug meter for a better estimate. Energy cost excludes existing daily standing charges. Regional averages are not individual supplier tariffs.

Daily projections assume 24 hours at the displayed hashrate and power. Yield uses the pool's current spot simulation with its standard fee included. Projections are not a balance, withdrawable funds, or a promised return. Browser mining can cost substantially more in electricity than it earns; payout minimums may take a long time to reach. The UI displays both minimums and approximate continuous-runtime days once a hashrate is known.

Wallet addresses are kept in page memory and sent to the configured mining bridge/pool after Start. They are not saved to a database or committed to the repo. The app sends no wallet data to the location, market-price, or electricity-data providers. Clicking Find my region contacts ipwho.is and shares the visitor's public IP; the page explains this before the click. It does not request precise browser geolocation. Rates and source dates are public; wallet permissions and mining consent are independent.

## Validation

```sh
npm test
npm run build
npm audit
```

Tests cover address/network validation, exact wallet routing, cross-site and arbitrary-target rejection, pool acknowledgements, energy/reward arithmetic, current-vs-future Ofgem periods, US cents conversion, and Eurostat dimension indexing. Test pool responses are fixtures. They do not submit work to third-party wallets or prove that an end-to-end payout occurred.

## Runtime provenance

Unmodified distribution from [aa022/RandomX-bonanza](https://github.com/aa022/RandomX-bonanza), commit `25741e126a687e39d715f3b921192e6125f450f2`, version 0.3.0. The distribution includes its licenses and manifest. No custom cryptographic algorithm or mining optimization was added. See `THIRD_PARTY.md`.

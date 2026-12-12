# Gruzzolo v2 — architecture and module contracts

Personal investment tracker. Italian UI, EUR base currency. Runs as a static PWA installed on the
iPhone (Safari → Aggiungi alla schermata Home) that works fully offline, plus a tiny read-only server
function that proxies public market data: Yahoo Finance for the portfolio (search, prices, dividends, FX) and the
TradingView screener for the Mercati tab (heatmaps, yield curves, macro indicators, indices, commodities, FX, crypto).
The desktop layout still exists (harmless) but the iPhone is the only target.

This file is the contract between modules. Signatures and shapes here are binding:
if you own a module, implement exactly these exports; if you consume one, use only these.

## Privacy rule (binding for every module)

- **User data never leaves the device.** Accounts, transactions, assets, settings and manual prices
  live only in this device's `localStorage` key `'gruzzolo:data:v2'` (`js/store.js`); the market cache lives in
  IndexedDB `'gruzzolo-market'` (`js/market.js`), the Mercati answers in IndexedDB `'gruzzolo-eco'` (`js/eco.js`).
  There is no account, no cloud copy, no sync.
- **The only network traffic is public market data from the app's own `/api`**: `health`, `search`, `chart`,
  `quotes`, `eco/*`. Requests carry only security names, tickers or ISINs (search, CSV import matching, prices) or
  fixed lists of public tickers (Mercati), never amounts, quantities, accounts or transactions. Company and crypto
  logos, country flags and commodity icons also come through our API (`/api/eco/logo`), so the app contacts no
  other site.
- **No third-party requests**: fonts are self-hosted in `fonts/` (Manrope and Bricolage Grotesque, OFL, `@font-face`
  in `css/app.css`); no CDN, analytics or Google Fonts. `dev/build-artifact.mjs` refuses to build a bundle that
  contains sync code, Claude storage (`use('db')`/`use('user')`) or Google Fonts.
- **Offline**: `sw.js` precaches every file the app loads (`APP_FILES`, checked against the import graph by
  `tests/offline.test.mjs`) and serves them cache-first with a background refresh (a new version arrives at the
  following start); `/api/*` is never cached by the service worker.
- **Storage persistence**: main.js calls `requestPersistentStorage()` (navigator.storage.persist) at boot; the Altro
  tab shows `storageStatus()` (granted or not, space used) in the group «Dove sono i tuoi dati».
- Other per-device keys are conveniences, not data: `'gruzzolo:ui:v2'` (UI state), `'gruzzolo:theme'`,
  `'gruzzolo:lastBackup'` (time of the last backup export, for the reminder in Altro).

## Hosting model

- Static files in `gruzzolo/` (no build step). ES modules loaded by `index.html` (`<script type="module" src="js/main.js">`).
- Server: Cloudflare Pages Function `gruzzolo/functions/api/[[path]].js` (same origin → `/api/...`).
  Setting `settings.apiBase` (default `''`) lets the app use another origin (`https://x.workers.dev`), so the function must send CORS headers.
- Without a reachable API (offline, a host without the function) the app still works: last downloaded prices, manual prices, demo data, curated catalog.
- Claude artifact build (preview only): `dev/build-artifact.mjs` bundles `js/main.js` with esbuild into one inline script + inline CSS
  (fonts as data: URIs). The preview stores data in its own browser `localStorage`, like the app; it has no service worker.
  Code must therefore not rely on module-relative `fetch` of JSON files (import data as JS modules instead).

## Files and owners

| File | Purpose |
|---|---|
| `index.html`, `manifest.webmanifest`, `sw.js`, `css/app.css` | Shell, PWA (offline precache), base design system (UI shell) |
| `fonts/` | Self-hosted woff2 fonts + `OFL.txt` |
| `js/util.js` | Dates, formatting, parsing, DOM helpers, icons, files (share sheet), storage status (FOUNDATION, exists) |
| `js/registry.js` | Global ACTIONS / FORMS / SHEETS registries (FOUNDATION, exists) |
| `js/app.js` | `app` hook object filled by main.js: render, toast, sheets (FOUNDATION, exists) |
| `js/state.js` | State `S`, data model, defaults, migrate, commit, memo (FOUNDATION, exists) |
| `js/engine.js` | Ledger, positions, daily valuation series, events (FOUNDATION, exists) |
| `js/market.js` | Market data cache + API client + refresh (core API exists; network layer to add) |
| `js/catalog.js` | Curated popular securities |
| `functions/api/[[path]].js` | Server: read-only Yahoo + TradingView proxy (public market data, stores nothing) |
| `dev/server.mjs` | Local dev server: static + `/api` via the same function |
| `js/metrics.js` | Performance and risk metrics |
| `js/markowitz.js` | Efficient frontier |
| `js/income.js` | Dividends / fixed income analytics |
| `js/costs.js` | Fees, taxes, stamp duty, Italian loss carry-forward ("zaino fiscale"), TER |
| `js/charts.js` | SVG charts with touch/mouse tooltips |
| `js/store.js` | Persistence: this device's localStorage only |
| `js/importer.js` | Broker CSV parsing and mapping (DEGIRO, Scalable Capital, generic) |
| `js/demo.js` | Example portfolio with synthetic market data |
| `js/main.js` | Boot, router, chrome (header, mobile tab bar, desktop sidebar), event delegation, sheets |
| `js/views/home.js` | Tab "Portafoglio" |
| `js/views/market.js`, `css/markets.css` | Tab "Mercati": segmented control and data loading of the four pages below |
| `js/views/eco-common.js` | Mercati: preferences (`S.ui.eco`), periods, number formats, flags, status line, empty states |
| `js/views/eco-overview.js` | Mercati → Panoramica: indices, government bonds (+ spread), AAA corporate bonds, commodities, FX, crypto |
| `js/views/eco-heatmap.js` | Mercati → Heatmap: index constituents (squarified treemap by sector), sector zoom, movers |
| `js/views/eco-curves.js` | Mercati → Curve: government yield curves, comparison with a past date, country table |
| `js/views/eco-cb.js` | Mercati → Tassi: central banks of USD, EUR, GBP, CHF, JPY: rate, next meeting, probabilities per meeting (today, yesterday, a week ago), expected path, the Fed's dot plot |
| `js/cbank.js` | Pure maths of the Tassi page: futures tickers and IMM periods, CME FedWatch method (Fed Funds futures), least-squares path from quarterly €STR/SONIA/SARON futures (meetings extended at the usual pace beyond the published calendar), Japanese bills as an indicative fallback, probability tree, dot plot medians, published calendars as fallback |
| `js/views/eco-macro.js` | Mercati → Macro: world choropleth of 6 indicators, regions/groups, ranking |
| `js/eco.js` | Mercati data layer: `/api/eco/*` answers in memory + IndexedDB, freshness, back-off |
| `js/treemap.js` | Squarified treemap layout (pure) |
| `js/world.js`, `dev/build-world.mjs` | World map (Equal Earth, Natural Earth 1:110m) + Italian names, continents, region views (generated) |
| `js/views/sheets.js` | Modal sheets: asset detail, transaction form/detail, confirm |
| `js/views/report.js`, `css/report.css`, `js/info.js` | Tab "Report": controls, navigator, sheet registry, metric explanations |
| `js/views/sheet-summary.js` | Report 1 "Riepilogo" |
| `js/views/sheet-visual.js` | Report 2 "Analisi visiva" |
| `js/views/sheet-composition.js` | Report 3 "Composizione" |
| `js/views/sheet-income.js` | Report 4 "Dividendi & Fixed Income" |
| `js/views/sheet-costs.js` | Report 5 "Costi d'intermediazione" |
| `js/views/sheet-risk.js` | Report 6 "Gestione del rischio" |
| `js/views/more.js`, `css/extra.css` | Tab "Altro": accounts, import, settings, fiscal, appearance, where your data is (privacy, storage), backup, price server, guide |
| `tests/*.test.mjs` | `node --test gruzzolo/tests` |

Code style: plain modern JS (ES2022), no frameworks, 2-space indent, single quotes, semicolons,
camelCase, English comments, Italian UI copy. Views return HTML strings; every user string goes through `esc()`.

## Conventions

- Dates are `'YYYY-MM-DD'` strings (local calendar). Months are `'YYYY-MM'`.
- Money is EUR `number`. Prices of an asset are in the asset's currency ("local").
- FX rate `fx` = units of currency per 1 EUR (same as Yahoo `EURUSD=X` close). `eur = local / fx`. EUR → 1.
- Yahoo FX symbol for currency `C`: `EUR${C}=X`. Currency `GBp`/`GBX` is normalized by market.js to `GBP` (prices / 100).
- Asset types (`TYPE_KEYS`): `stock, etf, fund, bond, crypto, cash, commodity, realestate, other`.
  Income on a `bond` is a coupon ("Cedola"); on `cash` it is interest.
- Categorical chart colors: `var(--c1)`…`var(--c8)` in fixed order; total portfolio `var(--accent-line)`; benchmark `var(--muted)`.
- Demo data: assets with `priceSource: 'demo'` read the synthetic history stored under `'demo:' + symbol` (also for FX and benchmark),
  so example data never collides with real market data.
- Never use `alert/confirm/prompt` (use `app.askConfirm`). Never `Date.now()` inside pure analytics (pass `today`).

## Data model (`S.data`, version 2)

```js
{
  v: 2,
  updatedAt: 0,                          // ms epoch of last local change (shown when importing a backup)
  settings: {
    started: false,                      // user left demo / created data
    riskFree: 0.02,                      // annual
    benchmark: { symbol: 'VWCE.DE', name: 'Vanguard FTSE All-World UCITS ETF' },
    taxRate: 0.26, govTaxRate: 0.125, stampDuty: 0.002,
    externalPL: {},                      // { '2023': -75 } fiscal P&L realized outside the app
    apiBase: '',                         // '' → same origin
    theme: 'auto',                       // 'auto' | 'light' | 'dark'
  },
  accounts: [{ id, name, broker, cashMode: 'auto' | 'track', demo? }],
  assets: { [id]: { id, name, ticker, symbol, isin, type, currency, exchange, sector, region, ter, priceSource: 'auto' | 'manual' | 'demo', demo? } },
  // ticker: short display code ('VWCE'); symbol: Yahoo symbol ('VWCE.DE'), '' for manual assets; ter: annual fraction (0.0022) or null
  txns: [Txn],
  prices: { [aid]: [[date, price], ...] },   // MANUAL price points only (local currency), sorted
  plans: [Plan],                            // savings plans (plans.js); [] in data from older versions
}
// Plan: { id, acc, aid, amount (€ of the first purchase, fees included), every: 1|2|3|6|12 (months), day: 1-28,
//         start (first purchase on `day` of that month, or of the next one), end?, step? (yearly increase, 0.02),
//         fee?, sepa (true: paid by SEPA debit from outside), paused?, done? (last scheduled day handled), skipped?, demo? }
// Txn extras: plan (id of its plan), gen (recorded by the plan itself), sepa (bought with money from outside:
//             never touches the cash of a tracked account, counted as an inflow).
// The watchlist of versions ≤ 2.1 ('watch') is dropped by migrate().
```

`Txn`:

```js
{
  id, acc, date, type,                 // type: buy | sell | div | deposit | withdraw | interest | fee | tax
  aid?,                                // buy, sell, div (required); interest/fee/tax optional
  qty?, price?,                        // buy/sell: price per unit in asset currency
  fx?,                                 // buy/sell: currency units per EUR at trade (omit or 1 for EUR)
  fee?,                                // EUR transaction commission (buy/sell)
  fxFee?,                              // EUR currency-conversion fee (AutoFX) (buy/sell/div)
  tax?,                                // EUR tax withheld (sell: capital gains; div: withholding)
  amount?,                             // EUR, positive: div NET received; deposit; withdraw; interest; fee; tax
  gross?,                              // EUR gross dividend (optional)
  kind?,                               // fee: 'transaction'|'autofx'|'connectivity'|'other'; tax: 'capital'|'income'|'stamp'|'other'
  note?, ref?, src?, demo?             // ref: broker order id; src: import batch id
}
```

Cash ledger of an account (EUR): deposit `+amount`, withdraw `−amount`, buy `−(qty·price/fx + fee + fxFee)`,
sell `+(qty·price/fx − fee − fxFee − tax)`, div `+amount`, interest `+amount`, fee `−amount`, tax `−amount`.

External flows (for TWR, IRR, "Flussi netti"):
- `cashMode: 'track'`: only deposit (inflow) and withdraw (outflow). Cash balance is part of the value.
- `cashMode: 'auto'` (default): cash is always 0; every event's cash delta is an external flow
  (negative delta → inflow of the same size, positive delta → outflow). deposit/withdraw are ignored.

Realized P&L of a sell (average cost, before taxes): `qty·price/fx − fee − fxFee − avgCostEUR·qty`
where avg cost includes buy fees. Taxes are reported separately.

## Foundation API (exists — read the source)

`js/util.js`: `iso, parseISO, todayISO, addDays, addMonths, dayDiff, isWeekend, monthKey, fmtDate, fmtMonth, MONTHS, MONTHS_LONG,
fmt.hide (bool), money, moneySigned, moneyLocal, priceFmt, pct, pctSigned, pctPlain, num, compact, qtyFmt, tone, parseNum, numInput,
esc, newId, clone, sum, mean, stdev, quantile, hashHue, icon(name, attrs), ICONS, contentWidth(), isDesktop(), debounce, epochToISO, fmtTime,
saveFile(filename, text, mime)` (iPhone: share sheet with the file → «Salva su File»; elsewhere a download; resolves `true` handed over, `false` cancelled),
`isStandalone()` (opened from the Home Screen icon), `async requestPersistentStorage()` → `true|false|null`,
`async storageStatus()` → `{ persisted: boolean|null, usage: number|null, quota: number|null, standalone }` (never throw).

`js/registry.js`: `ACTIONS` (name → `(el, event) => void`), `FORMS` (name → `(form, event) => void`),
`SHEETS` (name → `(args) => ({ title, body, after?, size?: 'wide' })`), `FORM_SHEETS` (Set of sheet names never re-rendered while open),
`INPUTS` (name → `(el, event) => void`, for `data-input` live inputs), `MOUNTS` (array of `() => void` run after every render).

`js/app.js`: `app.render()`, `app.toast(msg)`, `app.pushSheet(name, args)`, `app.popSheet()`, `app.closeSheets()`,
`app.renderSheet()`, `app.askConfirm({ title, text, ok, danger = true, onOk })`, `app.refreshPrices()` — all set by main.js.

`js/state.js`: constants `TYPE_KEYS, TYPE_LABEL, TYPE_PLURAL, SECTORS, REGIONS, CURRENCIES, BROKERS, TX_TYPES, TX_LABEL`;
`S` = `{ data, ver, loaded, sheets: [], ui: {...} }`; `D()`; `blankData()`; `migrate(raw)`; `asset(aid)`; `account(id)`;
`accName(id)`; `accountIds()`; `assetCode(asset)` (display code); `FEE_KINDS`, `TAX_KINDS` (labels); `scopeIds()` (accounts in the current filter); `scopeKey()`; `cached(key, fn)`; `bump()`;
`commit(message?)`; `hasDemo()`; `persistence` hooks; `saveUi()`/`restoreUi()`; `setPrice(aid, date, price)`; `incomeLabel(aid)`.

`S.ui` keys: `tab` ('home'|'report'|'market'|'more'), `scope` ('all' | account id), `range` (home chart: '1S','1M','3M','YTD','1A','3A','MAX'),
`chartMode` ('value'|'perf'), `sort`, `showClosed`, `hide`, `sheet` (report sheet index 0..5), `period` ('1M','3M','6M','1Y','YTD','ALL','CUSTOM'),
`from`, `to` (custom dates or null), `base100` (bool), `logScale` (bool), `allocBy`, `allocSel`, `incomeYear`, `txFilter`, `marketQuery`.

`js/engine.js` (all memoized by data + market version):

```js
historyFor(symbol) → History|null           // real market history, else the demo one ('demo:' + symbol)
assetHistory(asset) → History|null          // history used to price an asset (null for manual assets)
trackedSymbols() → string[]                 // linked assets, benchmark, FX pairs to keep fresh
sortTxns(list), fxSeries(ccy) → [[date, rate]]
priceSeries(aid) → [[date, price]]          // merged: market closes, manual points (win), trade prices before market data
priceOn(aid, date) → number|null            // carry forward; null before first point
fxOn(currency, date) → number               // units per EUR; 1 for EUR; carry forward; fallback to trade fx
lastQuote(aid) → { price, date, prev, change, changePct, currency, source } | null   // change vs previous close (local ccy)
txnsFor(accIds|null) → Txn[]                 // sorted by date then type order
getSeries(key) → Series|null                // key: 'all' | accountId; null if no transactions
positions({ accIds = null, date = today }) → Position[]   // open and closed (qty 0) positions as of date
realizedEvents(accIds|null) → [{ date, acc, aid, qty, proceeds, cost, pl, fee, fxFee, tax, txId }]
incomeEvents(accIds|null) → [{ date, acc, aid, kind: 'dividend'|'coupon'|'interest', net, tax, gross, fxFee, txId }]
costEvents(accIds|null) → [{ date, acc, aid, kind: 'transaction'|'autofx'|'connectivity'|'other', amount, txId, ref, desc }]
taxEvents(accIds|null) → [{ date, acc, aid, kind: 'capital'|'income'|'stamp'|'other', amount, txId }]
cashAt(accIds|null, date) → number
qtyAt(accIds|null, aid, date) → number
```

`Series` (calendar days, first transaction date → today):

```js
{
  key, accIds, start, end,
  dates: string[],
  value: Float64Array,      // EUR, positions market value + cash
  cash: Float64Array,       // EUR (0 for auto accounts)
  invested: Float64Array,   // EUR cost basis of open positions (incl. buy fees)
  flowIn: Float64Array,     // EUR external inflows (>= 0)
  flowOut: Float64Array,    // EUR external outflows (>= 0)
  income: Float64Array,     // EUR net dividends + coupons + interest received that day
  ret: Float64Array,        // daily time-weighted return: (value + flowOut) / (prevValue + flowIn) − 1, 0 if denominator <= 0
  byType: { [assetType]: Float64Array },  // market value by asset type; cash balance under 'cash'
  index(date) → number      // index of date in dates (clamped), -1 if before start
}
```

`Position`:

```js
{
  aid, asset, qty, priceLocal, priceDate, currency, fx,
  value,            // EUR
  cost,             // EUR cost basis incl. fees
  costLocal,        // local currency, excl. fees
  avgLocal,         // costLocal / qty
  avgEUR,           // cost / qty
  unreal, unrealPct,
  fxPL,             // unrealized FX component: value − valueLocal × (costEURexFees / costLocal)
  realized, income, fees, taxes,   // since inception up to date
  dayChange, dayChangePct,         // EUR, vs previous close (0 if unknown)
  weight,           // value / Σ value of open positions (cash balances excluded)
  accounts: [accId]
}
```

## market.js (core exists; add network + persistence)

```js
market.version                       // number, bump on any data change
market.apiBase                       // string ('' = same origin)
market.status                        // 'unknown' | 'online' | 'offline'
market.lastRefresh                   // ms or 0
market.getHistory(symbol) → History|null   // synchronous, from memory
market.inject(symbol, history, { persist = false })   // used by demo.js and network layer
market.fxSymbol(ccy) → 'EURUSD=X'
async market.init({ apiBase })       // open IndexedDB 'gruzzolo-market', load all histories into memory, ping /api/health
async market.search(query) → [{ symbol, name, exchange, type, typeDisp, sector, industry }]   // [] when offline
async market.ensureHistory(symbol, { force = false }) → History|null   // 10y daily (+dividends), cached, refetch if > 12h old and force
async market.refresh(symbols, { onProgress }) → { updated: string[], failed: string[] }   // latest quotes appended; also FX for their currencies
async market.lookup(symbol) → { symbol, name, currency, type, exchange, price } | null   // single quote + meta (for adding assets)
market.subscribe(fn)                 // called after data changes (UI re-render)
```

`History`: `{ symbol, currency, name, type, exchange, dates: string[], close: number[], adj: number[], divs: [[date, amountPerShare]], price, prev, time, updatedAt, synthetic? }`
(`adj` = dividend-adjusted close, same length as close; `price/prev/time` = last quote, previous close, quote epoch ms).
Yahoo `quoteType` → type: EQUITY→stock, ETF→etf, MUTUALFUND→fund, CRYPTOCURRENCY→crypto, INDEX→other, CURRENCY→other, FUTURE→commodity.

## Server API (`functions/api/[[path]].js`)

Exports `onRequest(context)` (Cloudflare Pages). Pure `fetch`-based so `dev/server.mjs` can call it with `{ request, env }`.
All responses JSON with `Access-Control-Allow-Origin: *`; OPTIONS preflight handled. Read-only: no storage, no user data.

- `GET /api/health` → `{ ok: true }`
- `GET /api/search?q=` → `{ results: [{ symbol, name, exchange, type, typeDisp, sector, industry }] }`
- `GET /api/chart?symbol=&range=10y&interval=1d` → `{ symbol, currency, name, type, exchange, price, prev, time, dates, close, adj, divs }`
- `GET /api/quotes?symbols=A,B,C` (≤ 50) → `{ quotes: { [symbol]: { currency, price, prev, time, dates, close, adj, divs } } }` (last ~5 days)

Yahoo endpoints: `https://query1.finance.yahoo.com/v1/finance/search`, `https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=&interval=&events=div,split&includeAdjustedClose=true`
(fallback host `query2`), browser-like `User-Agent`. Edge cache (Cache API when present): search 1h, chart 10y 12h, quotes 60s.

Mercati routes (one POST to `https://scanner.tradingview.com/{global|coin|economics2}/scan` each; compact arrays with a `cols` list):

- `GET /api/eco/quotes?t=TVC:FTMIB,FX_IDC:EURUSD,…` (≤ 200) → `{ at, cols, rows: { [ticker]: [price, chg, chgAbs, w, m1, m3, m6, ytd, y, time, ccy, name, ytm, maturity] } }`
  (percent units; pence and US cents converted; `ytm`/`maturity` for bonds). Edge cache 60 s.
- `GET /api/eco/heatmap?index=SPX|NDX|DJI|FTSEMIB|SX5E|SXXP|DAX|CAC|IBEX|AEX|SMI|UKX|NI225|HSI|CSI300` →
  `{ at, index, cols, rows: [[symbol, name, sector, industry, mcap (USD mln), price, ccy, chg, w, m1, m3, m6, ytd, y, logo]] }`. 120 s.
- `GET /api/eco/cb` → `{ at, banks: { USD|EUR|GBP|CHF|JPY: { rate, hi?, on, last: [date, change], meetings: [decision days] } }, dots: [{ date, years, dots: [[yearIndex, rate, count]] }] }`: Fed range and effective rate (New York Fed), ECB deposit rate (ECB data API), SARON (SNB data portal), policy rates and €STR/SONIA (TradingView economics), meeting calendars parsed from the five banks' sites, the dot plot (Figure 2) of the two latest Summary of Economic Projections. Each part optional (a failing site leaves it empty and the answer is not cached); 6 h. The futures prices come from `/api/eco/quotes` (CBOT:ZQ…, CME:ESR…, ICEEUR:SO3…, ICEEUR:SA3…).
- `GET /api/eco/yields` → `{ at, cols, curves: { [country]: [[months, yield, chgAbs, w, m1, ytd, y, time]] } }` (23 countries,
  tenors in `YIELD_TENORS`; w/m1/ytd/y are % changes of the yield divided by the ABSOLUTE old level: `yieldBefore()` in
  eco-overview.js turns them into levels, also across zero). 120 s.
- `GET /api/eco/macro` → `{ at, cols, data: { IRYY|INTR|GDP|GDPYY|UR|GDG: { [country]: [value, prev, time] } } }`. 6 h.
  Also contains aggregates (WW = world, EU = euro area): the view keeps only codes with a `NAMES` and `CONTINENT` entry.
- An answer with no rows is a 502 (never an empty 200 kept in the edge cache or on the phone).
- `GET /api/eco/crypto` → the 15 largest non-stablecoin cryptocurrencies, prices in USD. 120 s.
- `GET /api/eco/logo?id=apple` → SVG logo, `Content-Security-Policy: sandbox`, 30 days. Also flags (`country/IT`) and
  commodity icons (`metal/gold`, `commodity/wheat`, `crude-oil`: TradingView's logo ids of the futures). TradingView
  draws Hong Kong, Macao and Taiwan as a grey square: those three are drawn by the API (flag-icons, MIT); any other
  grey square is a 404. In the app, `flagSpan(cc)` (eco-common.js) is the round flag image with the emoji behind
  it: the emoji shows while offline or when the image fails (market.js removes a broken `.flag img`).
- `GET /api/eco/calendar` → economic calendar of US, EU, IT, DE, FR, ES, GB, CH, JP, CN from 3 days ago to 15 days ahead
  (TradingView economic-calendar): `{ at, from, to, cols, rows: [[id, date, country, title, period, actual, forecast, previous, unit, scale, high]] }`. 10 min.
- `GET /api/eco/inflation` → monthly HICP of Italy and the euro area since 1996 (Eurostat `prc_hicp_minr`, 2025 = 100):
  `{ at, base, start: '1996-01', series: { IT: [...], EA: [...] } }`. 12 h.
- `GET /api/eco/etf?isin=` → composition of an ETF from its public justETF profile (page + the two "Mostra di più"
  AJAX calls in the same session): `{ at, isin, name, date, count, top: [[name, pct, isin]], countries: [[name, pct]],
  sectors: [[name, pct]], source }`; an unknown ISIN or a product without holdings answers `{ none: true }`. 7 days.

## Analytics modules (pure functions; no DOM, no `Date.now()`)

### metrics.js

```js
periodBounds(series, from, to) → { i0, i1, startValue }      // i0 = first index inside period, startValue = value[i0-1] or 0
periodStats(series, from, to, { rf, benchRet? }) → {
  from, to, days, startValue, endValue, netFlows, inflows, outflows, income,
  twr, cagr, irr, vol, sharpe, sortino, maxDD, maxDDFrom, maxDDTo, activeVsBench, benchTwr, positiveShare
}
cumulative(dates, ret, from, to) → { dates, cum }             // cum[k] = Π(1+r) − 1 within period (first point 0)
drawdowns(cum) → number[]                                    // (1+cum)/runningMax(1+cum) − 1
monthlyReturns(dates, ret, from, to) → [{ month, r }]
businessDays(dates, ret) → { dates, ret }                    // weekends compounded into next weekday
rollingVol(dates, ret, window = 60) → { dates, vol }          // annualized √252, on business days, null until window filled
benchReturns(history, fxHistory|null, dates) → Float64Array   // daily total return of benchmark (adj close, EUR) aligned to calendar dates
xirr(flows: [{ date, amount }]) → number|null                 // amount < 0 investor pays, > 0 investor receives
annualize(twr, days) → number
regression(rp, rb, rf) → { beta, alpha, corr, te }           // daily arrays same length; alpha/te annualized
riskStats(ret, { rf, benchRet? }) → { annReturn, vol, maxDD, sharpe, sortino, var95, cvar95, gainLoss, positiveShare, beta, alpha, corr, te, n }
backProjected(positions, { years = 5, today }) → { dates, ret, bench?, weights: [{ aid, symbol, weight }], start, missing: [aid] }
  // constant current weights applied to each asset's daily EUR total-return history (market.getHistory adj + FX)
```

### markowitz.js

```js
frontier(input: { names: string[], returns: number[][] /* T×N weekly */, rf, periodsPerYear = 52, minW = 0.001, maxW = 0.2, points = 30, current?: number[] }) → {
  mu: number[], cov: number[][], shrinkage,                 // annualized, Ledoit–Wolf shrunk covariance
  frontier: [{ ret, vol, sharpe, weights }],
  minVar: {...}, maxSharpe: {...}, current: {...}|null,
  assets: [{ name, ret, vol }], maxWUsed
}
weeklyReturns(histories, fxHistories, { years = 10 }) → { dates, names, returns, missing }
frontierCsv(result) → string                               // ; separated, Italian decimals
```

### income.js

```js
incomeStats({ accIds, from, to, today }) → {
  total, dividends, coupons, interest, taxes,
  yield12m,                       // trailing 12m income / current value
  yieldPeriod,                    // income / average value, annualized
  priceReturn, incomeReturn,      // decomposition of period TWR
  forecast12m, forecastByAsset: [{ aid, amount, perShare, frequency }],
  byCurrency: [{ key, label, value }], bondByCurrency: [{ key, label, value }],
  calendar: (year) → [{ month: 0..11, items: [{ date, aid, amount, kind, forecast: bool }] }],
  cumulative: { dates, dividends, coupons },
  frequency: { label, byAsset: [{ aid, label, count }] },
  missing: [{ aid, date, perShare, qty, gross, net }]       // market dividends not yet recorded (suggestions)
}
```

### costs.js

```js
costStats({ accIds, from, to, today, settings }) → {
  transaction, autofx, connectivity, other, totalBroker,
  breakdown: [{ key, label, amount, share }],
  monthly: [{ month, broker, incomeTaxes, total }],
  events: [{ date, acc, kind, label, desc, ref, amount }],
  capitalTaxes, incomeTaxes, stampDuty: { amount, base, refDate, recorded }, totalTaxesPrevYear,
  ter: { end, average, coverage, annualCost, series: { dates, ter } }
}
fiscalBackpack({ accIds, today, settings }) → {
  rows: [{ year, portfolio, external, net, status: 'scaduta'|'compensata'|'anno positivo'|'usabile entro YYYY'|'in corso', expires, remaining }],
  available, potentialSaving, expired, notes: [string]
}
```

## charts.js

All functions return an HTML string (a `.chart` wrapper containing an `<svg>` and a legend) and register tooltip data under `id`.
`initCharts()` installs delegated pointer listeners once (crosshair + tooltip on lines, per-mark tooltip on bars/points; touch: drag to scrub).

```js
lineChart(id, { dates, series: [{ name, color, values, width?, dash?, area? }], w, h = 220, yFormat, log = false, zero = false, legend, tooltipValue?, ariaLabel })
barChart(id, { labels, series: [{ name, color, values }], w, h = 220, yFormat, legend, ariaLabel })   // grouped, negatives below zero line
stackedArea(id, { dates, series: [{ name, color, values }], w, h = 220, percent = true, legend, ariaLabel })
donutChart(id, { items: [{ key, label, value, color }], size = 200, centerValue, centerLabel, selected, actKey, ariaLabel })
scatterChart(id, { points: [{ x, y, label, color, r = 5 }], lines: [{ name, color, points: [{ x, y }], dash? }], w, h = 300, xFormat, yFormat, xLabel, yLabel, legend, ariaLabel })
sparkline(values, { w = 80, h = 28, color })
chartScrubHandlers(id, { onScrub(i), onEnd() })   // optional hooks, e.g. home hero update
```

## UI structure

- Mobile (< 900px): sticky header (brand, scope picker, privacy eye, refresh), bottom tab bar
  `Portafoglio | Report | (+) | Mercati | Altro`. Sheets are bottom sheets.
- Desktop (≥ 900px, kept but not a target; docs and copy talk about the iPhone only): left sidebar with the same destinations
  and a primary "Nuova transazione" button; content max 1240px; KPI grids 4 columns; chart grids 2 columns; sheets are centered dialogs.
- iPhone: `viewport-fit=cover`, safe-area insets on header/tab bar, inputs ≥ 16px, touch targets ≥ 44px, no hover-only affordances,
  `apple-mobile-web-app-capable`, icons, standalone display.

Shared CSS classes (defined in `css/app.css`): `.page`, `.page-head`, `.page-title`, `.eyebrow`, `.card`, `.card-head`, `.card-title`,
`.kpi-grid`, `.kpi`, `.kpi.wide`, `.kpi.hero`, `.kpi-label`, `.kpi-value`, `.kpi-sub`, `.badge.up|down|flat`, `.info-btn`,
`.chart-grid`, `.chart-card`, `.table-wrap`, `.table`, `.chips`, `.chip[aria-pressed]`, `.seg`, `.btn`, `.btn.primary|danger|sm|block`,
`.list`, `.row`, `.row-main`, `.row-title`, `.row-sub`, `.row-end`, `.row-value`, `.avatar`, `.pill.up|down|flat`, `.delta`, `.empty`,
`.banner`, `.toolbar`, `.field`, `.grid2`, `.form`, `.form-error`, `.muted`, `.up`, `.down`, `.num`, `.sr-only`, `.stack`, `.cluster`.
Design tokens: see `:root` in `css/app.css` (`--bg --surface --surface-2 --line --grid --ink --ink-2 --muted --accent --accent-ink
--accent-line --accent-soft --up --up-soft --down --down-soft --c1..--c8 --c-other --font-ui --font-display --radius`).

Metric explanations live in `js/info.js` as `INFO[key] = { title, text }`; any `.info-btn[data-act="info"][data-key]` opens them.
Report sheets register with `registerSheet({ id, order, title, subtitle, render(ctx) })` from `js/views/report.js`.

Report `ctx`:

```js
{ accIds, scopeKey, from, to, today, rf, settings,
  bench: { symbol, name, history|null, ret: Float64Array|null },   // ret aligned to series.dates
  base100, logScale, series /* total Series */, accSeries: { [accId]: Series },
  w /* inner width of a full-width card */, wHalf /* inner width of a half-width chart card */, desktop }
```

## Implemented module notes (read before using these modules)

These modules are finished and tested; the notes list behavior beyond the contract above.

- **market.js**: `market.init({ apiBase })` resolves after the IndexedDB load plus a health ping (≤ 4 s): do not block the first render on it. `market.subscribe(fn)` fires on data changes and on `status` changes. `market.refresh(symbols, { onProgress: (done, total) => …, force })` → `{ updated, failed, skipped?, offline? }`. Extras: `market.health` (`{ ok }` from the server), `market.ping()`, `market.clearCache()`, `market.isDemoSymbol(s)`. `ensureHistory` also fetches the FX history for a new currency. Yahoo may answer 429 (rate limit): the server falls back to the second host, then returns 503; keep cached data and say "riprova tra poco".
- **catalog.js**: `CATALOG` (200 verified instruments with `{ symbol, name, type, currency, exchange, group, isin?, ter?, sector?, region? }`), `GROUPS`, `BENCHMARKS` (`{ symbol, name, currency, desc }`, VWCE.DE first), `searchCatalog(q, limit)` (instant, offline), `findInCatalog(symbolOrIsin)`. To add an asset: `market.lookup(symbol)` (name, currency, type, price) then `market.ensureHistory(symbol)`; prefill sector/region/ter/isin from `findInCatalog`. Search UIs show `searchCatalog(q)` immediately, then merge `await market.search(q)`.
- **Server**: `/api/search` with an ISIN also returns other listings of the same fund (Milan and Xetra first). Chart/quotes include `splits`; quotes may include `errors`. Dev server: `PORT=8787 node dev/server.mjs` (static files + `/api`).
- **eco.js** (Mercati data): `eco.load(key, path, { maxAge, force })` downloads unless a copy of the same path is younger than
  `maxAge`, or the last try failed less than 30 s ago (`force` skips both); answers go to memory and IndexedDB `'gruzzolo-eco'`
  (at most 6 heatmaps kept). `eco.data(key)`, `eco.entry(key)` (`fetchedAt`), `eco.isLoading(key)`, `eco.failure(key)` (`{ message,
  offline }`), `eco.subscribe(fn)` (main.js re-renders the Mercati tab), `eco.logoUrl(id)`, `eco.clear()` (Altro → Svuota cache).
  Each page exports `wants()` → `[{ key, path, maxAge }]`; `views/market.js` loads them after every render of the tab and every 30 s
  while it stays open; the header refresh button calls `refreshCurrent()` on this tab. Freshness is judged only after the
  IndexedDB copy is in memory (no download at every start). Horizontal scrollers marked `data-keep-x="key"` keep their
  position across renders (first appearance: the pressed chip is brought into view).
- **Heatmap weights**: tiles are sized by market cap for every index; the "Indice" figure is the real change of the index
  (Panoramica quotes); sector averages, sector weights and «Peso nel …» use market cap, except Dow Jones and Nikkei 225,
  which are price-weighted (Nikkei: estimate, its price adjustment factors are not published by TradingView).
- **Crypto** prices and changes are shown in euro: change in € = (1 + change in $) / (1 + EUR/USD change) − 1.
- **metrics.js**: `cumulative()` first point is 0 on the period's first date; its `dates` equal `series.dates.slice(i0, i1 + 1)` — use them as the chart x axis. `benchReturns()` attaches `.dates` and `.coverageStart`: do not `.slice()` it if you need those (typed-array slices drop them); `periodStats` realigns a bench array by `.dates` when lengths differ, so passing the total's `bench.ret` for an account series is fine. `periodStats` extras: `i0, i1, shortPeriod` (days < 365: annualized CAGR/IRR/Sharpe are indicative — show a short note "periodo breve: valore annualizzato indicativo"), `gain, benchPartial, n`; `benchTwr`/`activeVsBench` are null without benchmark data. `resolvePeriod(period, { today, start, from, to })` → `{ from, to }` for the presets (use it in report.js). `riskStats(ret, { rf, benchRet, dates })` also returns `best, worst, maxDDFrom, maxDDTo`. `backProjected(...)`: `start` is the base date (not in `dates`); also returns `missingInfo [{ aid, name, reason: 'nohistory'|'short' }]`, `fxMissing`, `benchStart`, `n`; `bench` is 0 before `benchStart`. `rollingVol(dates, ret, window, { from, to })` can trim its output. Signs: `maxDD` negative; `var95`/`cvar95` positive daily losses; Sharpe/Sortino use CAGR − rf.
- **markowitz.js**: easiest entry point `portfolioFrontier(positions, { today, rf })` → `{ ok, error?, missing, notes, weekly: { start, end, weeks }, frontier, minVar, maxSharpe, current, assets, … }`. When ≤ 5 instruments the 20% cap is dropped (`capRelaxed`, explained in `notes`). `frontierCsv(res)` already starts with a BOM: `saveFile('frontiera-efficiente.csv', frontierCsv(res), 'text/csv;charset=utf-8')`. Expected returns are historical averages (can look huge for stocks that boomed): label the frontier as descriptive, not a forecast.
- **income.js**: `incomeStats({ accIds, from, to, today, settings? })`. Calendar items with `aid: null` are cash interest ("Interessi"); `forecast: true` items are estimates; use `years` for the year switch; `forecastByAsset[].perShare` is in `currency` (gross local for market data, net EUR for recorded). `missing[]` items carry `currency` and `kind`. Extras: `gross, count, value, income12m, twr, years`.
- **costs.js**: `costStats` extras: `stampTaxes, otherTaxes, totalTaxes, prevYear, prevYearTaxes, estimatedStamp` (> 0 means estimated, not recorded), `stampDuty.{ year, rate, note }`, `ter.{ value, date, byAsset }`; `monthly` is newest first. `fiscalBackpack` row statuses also include `'nessun movimento'`; rows have `gains, losses, ignored, offset, used, usedBy`; `expired` sums only displayed rows.
- **charts.js**: call `initCharts()` once at boot (injects chart CSS and listeners). Pass `w` as the exact inner pixel width (charts are not stretched; never give `.chart-svg` width:100%). Pass raw strings (charts escape them). `'YYYY-MM'` bar labels are formatted as months automatically. Benchmark style `{ color: 'var(--muted)', dash: true }`. `chartScrubHandlers(id, …)` must be re-attached after each render (push a function to `MOUNTS`). Hero chart on the page background: set `--chart-ring: var(--bg)` on its container. Donut next to its own list: `legend: false`; non-EUR donut: `format`. Scatter: frontier and CML as `lines` (CML `dash: true`), assets as points with `group: 'Titoli'`, special portfolios with `special: true` and a `group`; `tooltipX/tooltipY` formatters. `sparkline()` returns a bare `<svg class="spark">` (no tooltip). Extras: `niceTicks, logTicks, dateTicks, chartData, CHART_CSS`; `tooltipValue(v, seriesIndex, i)` on line/bar/stacked charts.

- **views/more.js** (tab Altro): group «Dove sono i tuoi dati» says the data stays on this iPhone (copy names the device only when the
  user agent is an iPhone/iPad, «questo dispositivo» elsewhere), what goes on the network, the storage status and a backup reminder.
  `storageStatus` is feature-detected (`import * as util`) and wrapped by `readStorageStatus()` (missing helper, throw or a 4 s hang → nulls);
  the row is filled after render (`MOUNTS` → `refreshStorage()`, at most every 30 s) and patched in place by `id="more-storage"`.
  A refused persistence can be asked again by tapping the row (`more-storage-persist`), except in Safari, where only the Home Screen app gets it.
  «Esporta backup» calls `saveFile` (share sheet) and records `'gruzzolo:lastBackup'`; `backupReminder()` flags no backup in 30 days.
  Guide topics: `iphone`, `offline`, `prices`.

- **plans.js** (PAC): `runPlans({ data, today, only })` records the purchases due, at the FINAL close of the execution day
  (first market day ≥ scheduled day; final once a later bar exists or the history was downloaded after that day; holes in
  the data use the last close before; days before the data starts are skipped). Manual-price securities buy at their last
  price on the scheduled weekday. A purchase already present around the day (imported or typed) is adopted instead of
  duplicated; `replaceWithReal()` lets imported purchases replace simulated ones. main.js runs it at start and after every
  price refresh. Engine: a `sepa` buy is treated like one of an 'auto' account (cash untouched, cost counted as inflow).
- **lookthrough.js**: `lookThrough(positions, entryOf)` weights each ETF's justETF composition by the position's value and
  adds shares (country from the ISIN) and bonds owned directly; lists end with "Altri" and "Non classificato" and add up
  to 100% of the value given. `views/lookthrough-view.js` downloads with eco.js (`etf:ISIN`, a week) and draws bar rows.
- **inflation.js**: `inflationBetween(data, from, to)` uses the index of the month before `from` and of the month of `to`
  (or the last published); the Report's real return is (1 + TWR) / (1 + inflation) − 1.
- **backupcrypt.js**: PBKDF2-SHA-256 (600 000 rounds) + AES-256-GCM, all in Web Crypto; the file never leaves the device unencrypted.
- **Design review**: `.claude/agents/gruzzolo-design.md` + `node dev/screens.mjs` (screens of every tab and sheet on
  iPhone 13 / SE / desktop, light and dark). Rules applied: thousands always grouped, sentence-case labels (uppercase only
  for eyebrows, group labels and table headers), secondary table columns marked `opt` (hidden under 600px), one hero per
  screen, pills with ▲/▼ and unsigned numbers vs signed inline amounts, ratios with 2 decimals.

## Calculation rules refined by the independent audit

An independent re-implementation (`tests/crosscheck.test.mjs`, 3950 comparisons on the demo and 8 edge cases) now protects these rules:

- External flows are **netted per day** (a same-day sell A / buy B in an `auto` account is not a deposit plus a withdrawal). A day that starts empty measures its return on the money spent on buys.
- Same-day buys and sells keep the **recorded order** (Italian average cost); a sell that would oversell waits for that day's buy.
- A `track` account overdraft is an external inflow repaid by later deposits; cash is valued at 0 per account while negative (`cashAt` still returns the ledger balance).
- Shares sold beyond those recorded enter at the sale price; `realizedEvents[].missingQty` reports them.
- Transaction numbers are sanitized in the engine (strings, missing fields): no NaN reaches series or views.
- `lastQuote` ignores future-dated points and returns `prevDate`; `positions().dayChange` includes the FX move.
- `periodStats.maxDD` includes the first day of the period (wealth index with a base); drawdown peaks are dated on the first day at the peak level.
- `incomeStats.yield12m` = dividends + coupons over the value of non-cash securities (`securitiesValue`); cash interest is excluded.
- `fiscalBackpack.crypto` (`{ rows, available, expired, lots, active }`): since 2023 crypto-assets (art. 67 c-sexies TUIR) offset only crypto gains, so they have their own silo.

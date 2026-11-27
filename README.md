# 🌾 AgriTech — Mandi-to-Market Supply Chain Optimizer

A decision-support app for India's mandi (wholesale market) supply chain. It shows crop arrivals, prices against the Minimum Support Price (MSP), transport delays and weather across 57 mandis in Haryana, Punjab and Uttar Pradesh. On top of that it gives a 4-week price outlook per crop and a crop ranking for your district, with your district found from your location if you like.

Built for the TransOrg AgentIQ Datathon — Track 3.

![Next.js](https://img.shields.io/badge/Next.js-16-black) ![React](https://img.shields.io/badge/React-19-61dafb) ![SQLite](https://img.shields.io/badge/SQLite-3-green)

**Contents:** [Features](#features) · [How it fits together](#how-it-fits-together) · [Quick start](#quick-start) · [The app](#the-app) · [Data](#data) · [Methodology](#methodology) · [Limitations](#limitations) · [Tech stack](#tech-stack) · [Project structure](#project-structure) · [Troubleshooting](#troubleshooting)

---

## Features

- **Dashboard:** arrivals trend, crop mix, top mandis, price vs MSP, price-crash watch, most delayed routes, and rainfall vs arrivals. One row of filters (period, crop, district, mandi) scopes every section, and the filters live in the URL so views can be shared.
- **Price forecast:** expected price for the next 4 weeks per crop, the likely sale-price range, the chance of selling below MSP, and how accurate the method was when tested.
- **Crop suggestions:** every crop ranked for your district on price vs MSP, risk, stability, local demand and supply, with the reasons shown.
- **Live location:** "Use my location" finds your nearest district entirely in the browser; your position is never sent anywhere.
- **Ask the data:** plain-English questions (some Hindi and Hinglish too) answered with a summary, a chart, a table and the exact SQL. Rule-based, with no external AI service.
- **Home page:** a dotted district map, live headline figures, expandable tool previews and shuffleable "market picks".
- **Light and dark theme** with an Auto / Light / Dark switch.

---

## How it fits together

```text
Dataset/agritech_analytics.db      one SQLite file: tables, views, forecasts and crop scores
          │  read-only, on every request
          ▼
web/  (Next.js)                    home · dashboard · forecast · suggestions · ask the data
```

All the modelling was done ahead of time, offline, by a Python pipeline (not included in this repository) that cleaned the datathon data and wrote the finished database. The web app only reads that database, so replacing the file updates the app on the next page load with no rebuild.

---

## Quick start

### Prerequisites

- **Node.js 22.13 or newer.** The app reads SQLite through Node's built-in `node:sqlite`. Check with `node --version`.

### 1. Run the app

```bash
git clone <this-repo-url>
cd <repo-folder>/web
npm install
npm run build
npm start            # http://localhost:3000
```

For development with hot reload, use `npm run dev` instead of build + start. To point the app at a different database file, set `AGRITECH_DB_PATH` before starting it.

### 2. Checks

```bash
cd web
npm run lint         # ESLint
npm test             # nearest-district (location) tests
```

---

## The app

| Page | What it shows |
|------|---------------|
| **Home** `/` | District map (dot size = arrivals; hover for details; click for suggestions), intro with expandable previews of each tool, headline figures, and "Price watch" / "Supply & logistics" picks with a ↻ shuffle button |
| **Dashboard** `/dashboard` | KPIs, daily arrivals, arrivals by crop, top mandis, price vs MSP (rupees for one crop, % gap for all crops), crash watch, delayed routes, rainfall × arrivals. Filters: `?from=&to=&crop=&district=&mandi=` |
| **Price forecast** `/forecast?crop=Wheat` | Next week's expected price, 80% sale range, chance below MSP, 4-week chart, all crops at a glance, backtest accuracy |
| **Crop suggestions** `/suggest?district=Sirsa` | District picker or "Use my location", district context (mandis, delay rate), and crops as expandable ranked rows with reasons |
| **Ask the data** `/ask` | Questions such as "What should I grow in Karnal?", "Plot price vs MSP for Rice" or "Top 10 routes with highest delays". `/ask?q=...` links open with the answer shown |

**On every page:**
- **Status bar:** your district, the last data date, and that district's last sensor reading (temperature and rain).
- **Theme switch:** Auto follows your operating system; Light or Dark is remembered.

**Accessibility:** every chart has a hover readout and a "View as table" version, colour is never the only signal, and everything works by keyboard.

**What the browser stores:** only two preferences, in `localStorage`: `theme` and `district`. Nothing is sent to any outside service: no analytics, no map tiles, no AI API.

---

## Data

Five datasets from the datathon (synthetic data, Jan–Sep 2026):

| Dataset | Database table | Rows | Cleaning applied |
|---------|----------------|------|------------------|
| Mandi master | `dim_mandi` | 57 | IDs normalised to `MANDI-001`; district, state and type per mandi |
| Crop arrivals | `fact_arrivals` | 23,767 | Quantities in quintals; 1,307 rows with an unknown unit have no quintal value |
| Prices & MSP | `fact_prices` | 12,000 | Currency stripped, districts recovered, MSP filled |
| Transport logistics | `fact_logistics` | 10,000 | Negative transit times flagged; 900 missing transit times imputed from timestamps; miles → km |
| Weather sensors | `fact_weather` | 15,000 | °F → °C, inches → mm, timestamps normalised |

- **Only the built database is in the repository.** The raw and cleaned CSV files are not included; redistribution follows the datathon's data-sharing terms.
- **District coordinates** for the map and location features are stored in the `dim_district` table (district headquarters, from Wikipedia).

### Database contents

| Kind | Tables / views |
|------|----------------|
| Dimensions | `dim_mandi`, `dim_district` |
| Facts | `fact_arrivals`, `fact_prices`, `fact_logistics`, `fact_weather` |
| Views | `vw_crop_summary`, `vw_mandi_performance`, `vw_arrival_trends`, `vw_price_vs_msp`, `vw_transit_delays`, `vw_weather_impact` |
| Predictions | `pred_price_forecast`, `pred_backtest`, `pred_crop_scores` |

### Validated metrics

| Metric | Value |
|--------|-------|
| Arrival records | 23,767 |
| Total arrivals | 5,737,853.08 qtl |
| Mandis / districts / crops | 57 / 18 / 7 (incl. Basmati) |
| Price records | 12,000 (610 missing modal price, 30 missing MSP) |
| Price crashes (modal price < MSP) | 4,585 (38.2%) |
| Transport records | 10,000 (539 with invalid negative transit time) |
| Valid trips / routes | 9,859 / 342 (trips include 900 imputed transit times) |
| Delayed trips | 1,830 (18.56%) |
| Weather records | 15,000 |
| Arrival days with / without weather | 5,884 / 5,775 |

---

## Methodology

**Price crash.** Any price record whose modal price is below that crop's MSP.

**Transport delay.** A trip is delayed when its transit time is more than 1.5× the average for its own mandi → warehouse route. Invalid (negative) transit times are excluded. The headline rate is delayed trips ÷ all trips.

**Weather × arrivals.** Sensor readings are collapsed to one row per sensor per day before joining, so arrivals are never double-counted. Sensor `SEN0xx` is paired with mandi `MANDI-0xx`. The relationship shown is correlation, not cause. In this data it is close to zero (r ≈ 0.01).

**What the data supports.** Over Jan–Sep 2026, prices have no trend or seasonality (weekly medians move 1–4%). No crop shows a measurable price difference between districts (one-way ANOVA, p > 0.35). MSP is constant per crop, and about 40% of sales fall below it everywhere. The forecasting and scoring choices below follow from that.

**Price forecast.** Three methods were backtested: same as last week, 4-week moving average, and long-run average. Each forecast 1–4 weeks ahead from each of the last 12 full weeks.
- **Result:** the long-run average won, with 1.03% average error vs 1.37% for "same as last week".
- **Shape:** forecasts are per crop (districts share them) and flat, because there's no trend to extend.
- **Sale range:** the 80% range is the spread of individual sale prices around the forecast.
- **Below-MSP chance:** the share of that range below MSP. It was off by about 8 percentage points on average in testing.

**Crop score (0–100), per district:**

| Factor | Weight | Scale |
|--------|--------|-------|
| Expected price vs MSP | 35% | −10% … +10% |
| Chance of selling above MSP | 25% | district rate blended with the crop-wide rate (smooths small samples) |
| Price stability | 15% | 0–20% price swing |
| Market depth (crop's share of local arrivals) | 15% | 0–25% |
| Local supply pressure (last 8 weeks vs before) | 10% | a surge lowers the score |

Fixed scales keep small differences small, so scores are honest about close calls; the app flags any top-two gap under 3 points. Confidence comes from the number of local price records: under 25 is low, 25–59 medium, 60+ high.

**Location.** The browser's position is matched to the nearest district headquarters (haversine distance) on the device. Only the district name is used. Anything more than 100 km from every district gets a warning.

---

## Limitations

- **Synthetic data.** Prices are nearly uniform across districts, so crop rankings mostly reflect crop-level price and risk. Rankings 1–6 are often within a few points of each other.
- **Market outlook only.** Suggestions know nothing about soil, water, season, input costs or yields.
- **Short history.** Under a year of data (Jan–Sep 2026), so no seasonal pattern can be learned. "Last month" and similar phrases count back from the last data date, not today.
- **Rough map.** Mandis are placed at their district's headquarters; the data has no mandi coordinates or district boundaries. Some mandi names don't match their district.
- **Sparse weather.** Bareilly and Saharanpur have no sensor reading on the last day.
- **Hosting.** The app reads `../Dataset/agritech_analytics.db` at runtime and needs a full Node.js runtime (not "edge"). `web/next.config.mjs` bundles the database with every server route, so it deploys to Vercel with **Root Directory** set to `web`, "Include files outside the root directory" left on, and Node.js 22.x or 24.x. Updating the data means committing a new database file and redeploying.

---

## Tech stack

| Layer | Tools |
|-------|-------|
| Data pipeline | Python, pandas, NumPy (run offline; not in this repository) |
| Database | SQLite (star schema + analytical views + prediction tables) |
| Forecasting | Rolling-origin backtest, pooled per-crop forecasts (pandas/NumPy) |
| Web app | Next.js 16 (App Router, Cache Components), React 19, JavaScript (ES modules, JSDoc typedefs) |
| Data access | Node's built-in `node:sqlite`, read-only, parameterised queries |
| Charts | Recharts, plus hand-written SVG for the map, sparkline and bars |
| Query agent | Rule-based intent and entity matching → parameterised SQL (no AI service) |
| Styling | Plain CSS with CSS variables; newsprint theme; light and dark |
| Quality | ESLint, Node test runner |

---

## Project structure

```text
./
├── Dataset/
│   └── agritech_analytics.db        # built database the app reads
├── web/                             # Next.js app (see web/README.md)
│   ├── app/                         #   pages: /, /dashboard, /forecast, /suggest, /ask; API: /api/agent
│   ├── components/                  #   UI: map, charts, filters, status bar, theme switch, agent UI…
│   ├── lib/                         #   database access, queries, agent, location, formatting
│   └── tests/                       #   nearest-district tests
└── README.md
```

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `Cannot find module 'node:sqlite'` or the app won't start | Upgrade to Node.js 22.13 or newer |
| `ExperimentalWarning: SQLite is an experimental feature` | Harmless; Node labels `node:sqlite` experimental |
| "Forecast tables are missing from the database" or database not found | Check `Dataset/agritech_analytics.db` is present and complete, or set `AGRITECH_DB_PATH` to the right file |
| "Use my location" doesn't work | Browsers only allow location on `https://` or `localhost`, and you must allow the permission prompt; otherwise pick your district from the list |
| Port 3000 already in use | `npm start -- -p 3001` |

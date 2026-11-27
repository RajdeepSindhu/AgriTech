# Mandi Intelligence — web app

The Next.js front end for the AgriTech project. It reads the prebuilt SQLite database (`../Dataset/agritech_analytics.db`) and never writes to it. For the project overview, data and methodology, see the [root README](../README.md).

## Requirements

- **Node.js 22.13 or newer.** Database access uses Node's built-in `node:sqlite`, so there's no native driver to compile.
- **A built database** at `../Dataset/agritech_analytics.db` (committed to the repo), or anywhere else via `AGRITECH_DB_PATH`.

## Commands

```bash
npm install
npm run dev      # development server with hot reload → http://localhost:3000
npm run build    # production build
npm start        # serve the production build → http://localhost:3000
npm run lint     # ESLint
npm test         # nearest-district tests (Node's built-in test runner)
```

| Environment variable | Default | Purpose |
|----------------------|---------|---------|
| `AGRITECH_DB_PATH` | `../Dataset/agritech_analytics.db` | Path to the SQLite database |

## Stack

- **Next.js 16.4** (App Router, Turbopack) with **Cache Components** and partial prerendering.
- **React 19** with the React Compiler, written in **JavaScript** (ES modules, `.js` / `.jsx`). Data shapes are documented as JSDoc `@typedef` comments, which editors use for autocomplete.
- **Recharts 3** for the line, area and scatter charts. The map, sparkline and bar lists are plain SVG/HTML.
- **Plain CSS** with variables (`app/globals.css`). No CSS framework.

## Layout

```text
app/
  layout.jsx            root layout: fonts, masthead, theme script, footer
  globals.css           all styles; colour tokens for light and dark
  page.jsx              /            home: map, tool rows, stats, market picks
  dashboard/page.jsx    /dashboard   filtered dashboard
  forecast/page.jsx     /forecast    price forecast + backtest
  suggest/page.jsx      /suggest     crop suggestions + location
  ask/page.jsx          /ask         query agent UI (supports ?q=)
  api/agent/route.js    POST /api/agent
components/
  Masthead, Nav, StatusBar, ThemeSwitch     header pieces
  DistrictMap, LocationPicker, LocateMessage map and location
  FilterShell, SelectNav                    URL-driven filters
  charts.jsx                                TimeSeries, RainScatter, ForecastChart (Recharts)
  ui.jsx                                    Section, Kpi, BarList, DataTable, TableView
  Picks, AskAgent, icons
lib/
  db.js                 read-only SQLite connection + query helpers (server-only)
  dashboard.js          dashboard queries and filter sanitising
  predictions.js        forecast, backtest, crop-score and district queries
  home.js               home page, map, status bar and market-pick queries
  agent.js              rule-based question → SQL agent (server-only)
  suggested.js          example questions
  geo.js                haversine + nearest district (pure, tested)
  useLocate.js          browser geolocation hook
  district-store.js     saved district in localStorage
  format.js             number/date formatting and named formats
tests/
  geo.test.mjs          nearest-district tests
```

## Conventions

- **Database code is server-only.** Everything that touches SQLite imports `lib/db.js`, which starts with `import "server-only"`, so the build fails if it's pulled into browser code.
- **Always use bound parameters.** Pass user-influenced values as `?` parameters to `all()` / `one()`. Only column names defined in code go into SQL strings. URL parameters are checked against real values before use (`sanitize()` in `lib/dashboard.js`; the agent matches against database vocabularies).
- **Pages are a static shell plus fresh data.** With Cache Components enabled, each page's default export renders the static parts, and the part that reads the database is an async component inside `<Suspense>` that calls `await connection()`. That component runs on every request, so a pipeline re-run shows up on the next load without rebuilding. New data-reading UI should follow the same pattern.
- **Server → client props must be plain data.** Functions can't be passed to Client Components, so number formats travel as names (`FormatKey` in `lib/format.js`, e.g. `format="inr"`). `lib/db.js` also copies SQLite rows into plain objects, because `node:sqlite` returns null-prototype rows.
- **Colours come from CSS variables only** (`--ink`, `--series-1`, `--critical`, …). Light values sit on `:root`; dark values are under `prefers-color-scheme` (Auto) and `:root[data-theme="dark"]` (forced). Charts use the same variables, so they follow the theme automatically.
- **Every chart has a table twin.** Use `TableView` under the chart and a hover tooltip on it. Don't rely on colour alone (pair it with a label or icon).
- **Browser state is limited to two `localStorage` keys:** `theme` and `district`. Read them through `useSyncExternalStore` (see `ThemeSwitch.jsx`, `StatusBar.jsx`) so server and client renders agree.

## Common changes

**Add a dashboard metric.** Add the query to `dashboardData()` in `lib/dashboard.js`, using `where(f, {...})` so the filters apply. Then render it in `app/dashboard/page.jsx`.

**Add an agent question type:**
1. Add the intent name to the `Intent` typedef in `lib/agent.js`.
2. Add its keywords to `detectIntent()`. Order matters: the first match wins.
3. Add a `case` in `runAgent()` returning `summary`, `columns`, `rows`, `sql`, and optionally `chart` + `chartData`.
4. Add an example to `lib/suggested.js`.

**Add a page.** Create `app/<name>/page.jsx` following the shell + `<Suspense>` + `connection()` pattern, then add a link in `components/Nav.jsx`.

**Change theme colours.** Edit the tokens at the top of `app/globals.css`, keeping the three blocks (light, OS-dark, forced-dark) in sync.

## Notes

- **Plain JavaScript, no build-time type checking.** `package.json` sets `"type": "module"`, so `.js` files are ES modules. `jsconfig.json` defines the `@/` import alias (e.g. `@/lib/db`) and gives editors project-wide navigation.
- **Hydration:** text that mixes literals and `{values}` inside an SVG `<title>` must be one template string. React renders `<title>` as a single text node on the server, so mixed children cause a hydration mismatch (see `DistrictMap.jsx`).
- `AGENTS.md` is generated by `next dev` and points coding agents to the docs bundled in `node_modules/next/dist/docs/`. It's meant to be committed.
- `next.config.mjs` sets `allowedDevOrigins: ["127.0.0.1"]` so the dev server also works when opened at `127.0.0.1` rather than `localhost`.
- Node prints `ExperimentalWarning: SQLite is an experimental feature`. It's harmless.

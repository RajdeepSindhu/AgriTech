// Data for the /dashboard page. Every query takes the same Filters (from the URL) so all
// sections agree. Where a source has no matching column (routes have no date or crop,
// weather has no crop), that filter is skipped and the page says so.
import "server-only";

import { all, one } from "./db";

/**
 * Active filters. Dates are YYYY-MM-DD; mandi is a mandi_id. Undefined = no filter.
 * @typedef {{
 *   from?: string;
 *   to?: string;
 *   crop?: string;
 *   district?: string;
 *   mandi?: string; // mandi_id
 * }} Filters
 */

/**
 * @typedef {{
 *   minDate: string;
 *   maxDate: string;
 *   crops: string[];
 *   districts: string[];
 *   mandis: { id: string; name: string; district: string | null }[];
 * }} FilterOptions
 */

/** Values for the filter dropdowns and date pickers, read from the data itself. */
export function filterOptions() {
  const range = one("SELECT MIN(date_str) AS minDate, MAX(date_str) AS maxDate FROM fact_arrivals");
  const crops = all("SELECT DISTINCT crop_name AS c FROM fact_arrivals WHERE crop_name IS NOT NULL ORDER BY 1").map(
    (r) => r.c,
  );
  const districts = all("SELECT DISTINCT district AS d FROM dim_mandi WHERE district IS NOT NULL ORDER BY 1").map(
    (r) => r.d,
  );
  const mandis = all("SELECT mandi_id AS id, mandi_name AS name, district FROM dim_mandi ORDER BY mandi_name");
  return { ...range, crops, districts, mandis };
}

/** Keep only values that exist in the data, so URL params can never reach SQL unchecked. */
export function sanitize(raw, opts) {
  const s = (k) => (typeof raw[k] === "string" ? raw[k] : undefined);
  const isDate = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const crop = s("crop");
  const district = s("district");
  const mandi = s("mandi");
  return {
    from: isDate(s("from")),
    to: isDate(s("to")),
    crop: crop && opts.crops.includes(crop) ? crop : undefined,
    district: district && opts.districts.includes(district) ? district : undefined,
    mandi: mandi && opts.mandis.some((m) => m.id === mandi) ? mandi : undefined,
  };
}

/** @typedef {{ sql: string; params: import("node:sqlite").SQLInputValue[] }} Where */

/**
 * Build a WHERE clause for the given filters. `cols` maps each filter to the column it
 * applies to in this query (a filter with no column is skipped). Values are always bound
 * as `?` parameters; only the column names, which come from this file, go into the SQL text.
 */
function where(f, cols) {
  const parts = [];
  const params = [];
  if (cols.date && f.from) {
    parts.push(`${cols.date} >= ?`);
    params.push(f.from);
  }
  if (cols.date && f.to) {
    parts.push(`${cols.date} <= ?`);
    params.push(f.to);
  }
  if (cols.crop && f.crop) {
    parts.push(`${cols.crop} = ?`);
    params.push(f.crop);
  }
  if (cols.district && f.district) {
    parts.push(`${cols.district} = ?`);
    params.push(f.district);
  }
  if (cols.mandi && f.mandi) {
    parts.push(`${cols.mandi} = ?`);
    params.push(f.mandi);
  }
  return { sql: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}

// Column mappings: arrivals (a = fact_arrivals, m = dim_mandi) and prices (v = vw_price_vs_msp)
const ARR = { date: "a.date_str", crop: "a.crop_name", district: "m.district", mandi: "a.mandi_id" };
const PRICE = { date: "v.date", crop: "v.crop_name", district: "v.district", mandi: "v.mandi_id" };

/**
 * Everything the dashboard shows for one set of filters: KPIs, arrival trend, crop mix,
 * top mandis, price series and crash watch, delayed routes, and weather points.
 * Runs about a dozen small SQLite queries; the database is local, so this takes milliseconds.
 */
export function dashboardData(f) {
  const wa = where(f, ARR);
  const arrivalsFrom = `FROM fact_arrivals a LEFT JOIN dim_mandi m ON a.mandi_id = m.mandi_id ${wa.sql}`;

  const totalArrivals = one(`SELECT SUM(a.arrival_quantity_qtl) AS v ${arrivalsFrom}`, wa.params)?.v ?? 0;

  const trend = all(
    `SELECT a.date_str AS date, ROUND(SUM(a.arrival_quantity_qtl), 2) AS qtl ${arrivalsFrom}
     GROUP BY a.date_str ORDER BY a.date_str`,
    wa.params,
  );

  const byCrop = all(
    `SELECT a.crop_name AS name, ROUND(SUM(a.arrival_quantity_qtl), 2) AS qtl ${arrivalsFrom}
     GROUP BY a.crop_name HAVING qtl > 0 ORDER BY qtl DESC`,
    wa.params,
  );

  const topMandis = all(
    `SELECT m.mandi_name AS name, m.district AS district, ROUND(SUM(a.arrival_quantity_qtl), 2) AS qtl ${arrivalsFrom}
     GROUP BY a.mandi_id ORDER BY qtl DESC LIMIT 5`,
    wa.params,
  );

  // ── Prices ──
  const wp = where(f, PRICE);
  const priceFrom = `FROM vw_price_vs_msp v ${wp.sql}`;
  const priceTotals = one(`SELECT SUM(v.is_price_crash) AS crashes, COUNT(*) AS records ${priceFrom}`, wp.params);

  // One crop: rupee prices vs its MSP. All crops: % gap to MSP (prices of different crops can't be averaged).
  const priceSeries = f.crop
    ? all(
        `SELECT v.date AS date, ROUND(AVG(v.modal_price), 2) AS value
         ${priceFrom} ${wp.sql ? "AND" : "WHERE"} v.modal_price IS NOT NULL
         GROUP BY v.date ORDER BY v.date`,
        wp.params,
      )
    : all(
        `SELECT v.date AS date, ROUND(AVG((v.modal_price - v.msp) * 100.0 / v.msp), 2) AS value
         ${priceFrom} ${wp.sql ? "AND" : "WHERE"} v.modal_price IS NOT NULL AND v.msp > 0
         GROUP BY v.date ORDER BY v.date`,
        wp.params,
      );
  const msp = f.crop
    ? (one("SELECT MAX(msp) AS msp FROM fact_prices WHERE crop_name = ?", [f.crop])?.msp ?? null)
    : null;

  // Deepest crashes ranked by % below MSP (not rupees), so cheap and expensive crops compare fairly
  const worstGaps = all(
    `SELECT v.date AS date, v.mandi_name AS mandi, v.crop_name AS crop,
            ROUND(v.price_deviation, 0) AS gap, ROUND(v.price_deviation * 100.0 / v.msp, 1) AS gapPct
     ${priceFrom} ${wp.sql ? "AND" : "WHERE"} v.is_price_crash = 1
     ORDER BY v.price_deviation * 1.0 / v.msp ASC LIMIT 5`,
    wp.params,
  );

  const crashByCrop = all(
    `SELECT v.crop_name AS name, SUM(v.is_price_crash) AS crashes, COUNT(*) AS records ${priceFrom}
     GROUP BY v.crop_name ORDER BY crashes DESC`,
    wp.params,
  );

  // ── Logistics (route view has no date or crop) ──
  // The KPI delay rate is total delayed ÷ total trips (trip-weighted), not an average of route rates.
  const wl = where(f, { district: "m.district", mandi: "t.mandi_id" });
  const delayFrom = `FROM vw_transit_delays t LEFT JOIN dim_mandi m ON t.mandi_id = m.mandi_id ${wl.sql}`;
  const delayTotals = one(
    `SELECT SUM(t.total_trips) AS trips, SUM(t.delayed_trips) AS delayed, COUNT(*) AS routes ${delayFrom}`,
    wl.params,
  );
  const worstRoutes = all(
    `SELECT m.mandi_name AS mandi, t.destination_warehouse AS warehouse, t.total_trips AS trips,
            t.delayed_trips AS delayed, t.delay_rate AS rate, t.avg_transit_hours AS avgHours
     ${delayFrom} ${wl.sql ? "AND" : "WHERE"} t.total_trips >= 12
     ORDER BY t.delay_rate DESC LIMIT 10`,
    wl.params,
  );

  // ── Weather (view is per mandi-day across crops; crop filter doesn't apply) ──
  const ww = where(f, { date: "w.date", district: "m.district", mandi: "w.mandi_id" });
  const weatherFrom = `FROM vw_weather_impact w LEFT JOIN dim_mandi m ON w.mandi_id = m.mandi_id ${ww.sql}`;
  const weatherPoints = all(
    `SELECT ROUND(w.total_rainfall_mm, 1) AS rain, ROUND(w.daily_arrivals_qtl, 1) AS qtl, w.date AS date, w.mandi_name AS mandi
     ${weatherFrom} ${ww.sql ? "AND" : "WHERE"} w.total_rainfall_mm IS NOT NULL AND w.daily_arrivals_qtl IS NOT NULL`,
    ww.params,
  );
  const weatherCoverage = one(
    `SELECT SUM(CASE WHEN w.total_rainfall_mm IS NOT NULL THEN 1 ELSE 0 END) AS matched, COUNT(*) AS total ${weatherFrom}`,
    ww.params,
  );

  return {
    totalArrivals,
    trend,
    byCrop,
    topMandis,
    crashes: priceTotals.crashes ?? 0,
    priceRecords: priceTotals.records,
    priceSeries,
    msp,
    worstGaps,
    crashByCrop,
    trips: delayTotals.trips ?? 0,
    delayed: delayTotals.delayed ?? 0,
    routes: delayTotals.routes,
    worstRoutes,
    weatherPoints,
    weatherMatched: weatherCoverage.matched ?? 0,
    weatherTotal: weatherCoverage.total,
  };
}

/** @typedef {ReturnType<typeof dashboardData>} DashboardData */

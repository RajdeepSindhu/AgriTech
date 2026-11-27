// Data for the home page and the masthead status bar: headline stats, the district map,
// the tool-row previews and the "market picks" panels.
// Prediction-dependent parts return empty results until build_predictions.py has run.
import "server-only";
import { all, one } from "./db";
import { monthTick } from "./format";
import { hasPredictions } from "./predictions";

/** Headline figures: data period, coverage, total arrivals, % of sales below MSP, % of trips delayed. */
export function homeStats() {
  const range = one("SELECT MIN(date_str) AS start, MAX(date_str) AS end FROM fact_arrivals");
  const counts = one(
    `SELECT (SELECT COUNT(*) FROM dim_mandi) AS mandis,
            (SELECT COUNT(DISTINCT district) FROM dim_mandi WHERE district IS NOT NULL) AS districts,
            (SELECT COUNT(DISTINCT crop_name) FROM fact_arrivals WHERE crop_name IS NOT NULL) AS crops`,
  );
  const arrivals = one("SELECT SUM(arrival_quantity_qtl) AS qtl FROM fact_arrivals").qtl ?? 0;
  const prices = one("SELECT SUM(is_price_crash) AS crashes, COUNT(*) AS records FROM vw_price_vs_msp");
  const delay = one("SELECT SUM(delayed_trips) AS delayed, SUM(total_trips) AS trips FROM vw_transit_delays");
  return {
    ...range,
    ...counts,
    arrivals,
    crashShare: prices.records ? (prices.crashes / prices.records) * 100 : 0,
    delayRate: delay.trips ? (delay.delayed / delay.trips) * 100 : 0,
  };
}

/* ── District map + status bar ─────────────────────────────────────── */

/**
 * @typedef {{
 *   district: string;
 *   state: string;
 *   lat: number;
 *   lon: number;
 *   mandis: number;
 *   arrivals: number;
 *   topCrop: string | null;
 *   weatherDate: string | null;
 *   tempC: number | null;
 *   rainMm: number | null;
 * }} MapDistrict
 */

/**
 * One row per district for the map and status bar: coordinates, mandi count, total arrivals,
 * the rank-1 crop, and the district's latest weather (average of its sensors on the most
 * recent day any of them reported).
 * Sensors map to districts through their mandi: sensor SEN047 pairs with MANDI-047, whose
 * numeric part is substr(mandi_id, 7).
 */
export function mapDistricts() {
  if (!hasPredictions()) return [];
  return all(
    `WITH arr AS (
       SELECT m.district, SUM(a.arrival_quantity_qtl) AS arrivals
       FROM fact_arrivals a JOIN dim_mandi m ON a.mandi_id = m.mandi_id GROUP BY m.district
     ),
     w AS (
       SELECT m.district, w.date_str, w.temperature_c, w.rainfall_mm
       FROM fact_weather w JOIN dim_mandi m ON CAST(substr(m.mandi_id, 7) AS INTEGER) = w.mandi_num
       WHERE w.date_str IS NOT NULL AND m.district IS NOT NULL
     ),
     last AS (SELECT district, MAX(date_str) AS d FROM w GROUP BY district),
     wx AS (
       SELECT w.district, l.d AS weatherDate, ROUND(AVG(w.temperature_c), 1) AS tempC, ROUND(AVG(w.rainfall_mm), 1) AS rainMm
       FROM w JOIN last l ON l.district = w.district AND l.d = w.date_str GROUP BY w.district, l.d
     )
     SELECT d.district, d.state, d.lat, d.lon, d.mandi_count AS mandis,
            COALESCE(arr.arrivals, 0) AS arrivals,
            (SELECT crop_name FROM pred_crop_scores s WHERE s.district = d.district AND s.rank = 1) AS topCrop,
            wx.weatherDate, wx.tempC, wx.rainMm
     FROM dim_district d
     LEFT JOIN arr ON arr.district = d.district
     LEFT JOIN wx ON wx.district = d.district
     ORDER BY d.state, d.district`,
  );
}

/* ── Tool previews (expanding rows on the home page) ───────────────── */

/** Content for the expandable tool rows: weekly arrivals (sparkline), next-week forecasts, top crop counts. */
export function previews() {
  const weekly = all(
    `SELECT date(date_str, '-' || ((CAST(strftime('%w', date_str) AS INTEGER) + 6) % 7) || ' days') AS week,
            SUM(arrival_quantity_qtl) AS qtl
     FROM fact_arrivals GROUP BY week ORDER BY week`,
  );
  const predictions = hasPredictions();
  const forecasts = predictions
    ? all(
        `SELECT crop_name AS crop, forecast_price AS price, msp, prob_below_msp AS risk
         FROM pred_price_forecast WHERE horizon_weeks = 1 ORDER BY crop_name`,
      )
    : [];
  const topCrops = predictions
    ? all(
        `SELECT crop_name AS crop, COUNT(*) AS districts FROM pred_crop_scores
         WHERE rank = 1 GROUP BY crop_name ORDER BY districts DESC, crop_name`,
      )
    : [];
  return { weekly, forecasts, topCrops };
}

/* ── Market picks (shuffle panels) ─────────────────────────────────── */

/**
 * One market pick: a 2-letter badge, title, subtitle, a link into a filtered view, and its kind label.
 * @typedef {{ code: string; title: string; subtitle: string; href: string; kind: string }} Pick
 */

// Badge text for a crop ("Wheat" -> "Wh") and a safe query-string builder for links
const code = (crop) => crop.slice(0, 2);
const q = (o) => new URLSearchParams(o).toString();

/** Interleave several lists so each "page" of picks mixes kinds. */
function interleave(...lists) {
  const out = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/**
 * Pools of picks for the two home-page panels. "Recent" means the last 30 days of data
 * (counted back from `end`, the last data date, not today). Each pool mixes several kinds
 * of insight (see interleave) so every page of 4 the shuffle button shows is varied.
 * The window functions (ROW_NUMBER ... PARTITION BY crop) pick the single top row per crop.
 */
export function marketPicks(end) {
  const since = one("SELECT date(?, '-29 days') AS d", [end]).d;
  const predictions = hasPredictions();

  // Price watch
  const fc = predictions
    ? all(
        `SELECT crop_name AS crop, forecast_price AS price, msp, prob_below_msp AS risk
         FROM pred_price_forecast WHERE horizon_weeks = 1 ORDER BY prob_below_msp DESC`,
      ).map((r) => ({
        kind: "Forecast",
        code: code(r.crop),
        title: `${r.crop}: ₹${Math.round(r.price).toLocaleString("en-IN")} expected`,
        subtitle: `${r.price >= r.msp ? "+" : ""}${(((r.price - r.msp) / r.msp) * 100).toFixed(1)}% vs MSP · ${Math.round(r.risk * 100)}% of sales below it`,
        href: `/forecast?${q({ crop: r.crop })}`,
      }))
    : [];
  const crashes = all(
    `SELECT crop_name AS crop, mandi_name AS mandi, mandi_id AS mandiId, date, gap FROM (
       SELECT v.crop_name, v.mandi_name, v.mandi_id, v.date, v.price_deviation * 100.0 / v.msp AS gap,
              ROW_NUMBER() OVER (PARTITION BY v.crop_name ORDER BY v.price_deviation * 1.0 / v.msp) AS rn
       FROM vw_price_vs_msp v WHERE v.is_price_crash = 1 AND v.date >= ? AND v.mandi_name IS NOT NULL
     ) WHERE rn = 1 ORDER BY gap`,
    [since],
  ).map((r) => ({
    kind: "Deepest crash, last 30 days",
    code: code(r.crop),
    title: `${r.crop} at ${r.mandi}`,
    subtitle: `${r.gap.toFixed(1)}% vs MSP on ${monthTick(r.date)}`,
    href: `/dashboard?${q({ crop: r.crop, mandi: r.mandiId, from: since, to: end })}`,
  }));
  const crashShare = all(
    `SELECT crop_name AS crop, SUM(is_price_crash) * 100.0 / COUNT(*) AS share, COUNT(*) AS n
     FROM vw_price_vs_msp WHERE date >= ? GROUP BY crop_name HAVING n >= 20 ORDER BY share DESC`,
    [since],
  ).map((r) => ({
    kind: "Below MSP, last 30 days",
    code: code(r.crop),
    title: `${r.crop}: ${r.share.toFixed(0)}% of sales below MSP`,
    subtitle: `${r.n} price records in the last 30 days`,
    href: `/dashboard?${q({ crop: r.crop, from: since, to: end })}`,
  }));

  // Supply & logistics
  // (Supply surges only use high-confidence districts; thin districts produce capped +100% noise.)
  const busiest = all(
    `SELECT crop, mandi, mandiId, qtl FROM (
       SELECT a.crop_name AS crop, m.mandi_name AS mandi, a.mandi_id AS mandiId, SUM(a.arrival_quantity_qtl) AS qtl,
              ROW_NUMBER() OVER (PARTITION BY a.crop_name ORDER BY SUM(a.arrival_quantity_qtl) DESC) AS rn
       FROM fact_arrivals a JOIN dim_mandi m ON a.mandi_id = m.mandi_id
       WHERE a.date_str >= ? GROUP BY a.crop_name, a.mandi_id
     ) WHERE rn = 1 ORDER BY qtl DESC`,
    [since],
  ).map((r) => ({
    kind: "Busiest mandi, last 30 days",
    code: code(r.crop),
    title: r.mandi,
    subtitle: `Most ${r.crop}: ${Math.round(r.qtl).toLocaleString("en-IN")} qtl in 30 days`,
    href: `/dashboard?${q({ crop: r.crop, mandi: r.mandiId, from: since, to: end })}`,
  }));
  const routes = all(
    `SELECT m.mandi_name AS mandi, t.mandi_id AS mandiId, t.destination_warehouse AS wh, t.delay_rate AS rate, t.total_trips AS trips
     FROM vw_transit_delays t JOIN dim_mandi m ON t.mandi_id = m.mandi_id
     WHERE t.total_trips >= 12 ORDER BY t.delay_rate DESC LIMIT 7`,
  ).map((r) => ({
    kind: "Most delayed route",
    code: "→",
    title: `${r.mandi} → ${r.wh}`,
    subtitle: `${(r.rate * 100).toFixed(0)}% of ${r.trips} trips delayed`,
    href: `/dashboard?${q({ mandi: r.mandiId })}`,
  }));
  const surges = predictions
    ? all(
        `SELECT crop_name AS crop, district, supply_change_pct AS change FROM pred_crop_scores
         WHERE confidence = 'high' AND supply_change_pct >= 20 ORDER BY supply_change_pct DESC LIMIT 7`,
      ).map((r) => ({
        kind: "Supply surge",
        code: code(r.crop),
        title: `${r.crop} in ${r.district}`,
        subtitle: `Arrivals up ${r.change.toFixed(0)}% in the last 8 weeks`,
        href: `/suggest?${q({ district: r.district })}`,
      }))
    : [];

  return {
    price: interleave(fc, crashes, crashShare),
    supply: interleave(busiest, routes, surges),
  };
}

// Read access to the tables written by src/analytics/build_predictions.py:
// pred_price_forecast, pred_backtest, pred_crop_scores and dim_district.
// The row types mirror those tables' columns.
import "server-only";
import { all, one } from "./db";

/**
 * One crop × forecast week (pred_price_forecast).
 * @typedef {{
 *   crop_name: string;
 *   week_start: string;
 *   horizon_weeks: number;
 *   forecast_price: number;
 *   price_p10: number;
 *   price_p90: number;
 *   msp: number;
 *   prob_below_msp: number;
 *   method: string;
 *   n_obs: number;
 *   confidence: string;
 *   data_through: string;
 * }} ForecastRow
 */

/**
 * Accuracy of one forecasting method for one crop, or for all crops pooled (crop_name = "ALL").
 * @typedef {{
 *   crop_name: string;
 *   method: string;
 *   mae_inr: number;
 *   mape_pct: number;
 *   below_msp_calibration_err: number;
 *   n_forecasts: number;
 *   is_selected: number;
 *   improvement_vs_naive_pct: number | null;
 * }} BacktestRow
 */

/**
 * One crop's market-outlook score in one district (pred_crop_scores).
 * @typedef {{
 *   district: string;
 *   state: string;
 *   crop_name: string;
 *   rank: number;
 *   score: number;
 *   forecast_price: number;
 *   price_p10: number;
 *   price_p90: number;
 *   msp: number;
 *   margin_pct: number;
 *   prob_below_msp: number;
 *   volatility_pct: number;
 *   local_share_pct: number;
 *   supply_change_pct: number;
 *   local_median_price: number | null;
 *   arrival_qtl: number | null;
 *   n_price_obs: number;
 *   confidence: "low" | "medium" | "high";
 *   reasons: string;
 * }} ScoreRow
 */

/**
 * @typedef {{
 *   district: string;
 *   state: string;
 *   lat: number;
 *   lon: number;
 *   mandi_count: number;
 *   delay_rate: number | null;
 *   total_trips: number | null;
 * }} District
 */

/**
 * True when build_predictions.py has been run. Pages call this first and show a
 * "run the pipeline step" message instead of crashing on a missing table.
 */
export function hasPredictions() {
  return (
    one(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('pred_price_forecast','pred_crop_scores','dim_district')",
    )?.n === 3
  );
}

export function forecastCrops() {
  return all("SELECT DISTINCT crop_name AS c FROM pred_price_forecast ORDER BY 1").map((r) => r.c);
}

export function forecastFor(crop) {
  return all("SELECT * FROM pred_price_forecast WHERE crop_name = ? ORDER BY horizon_weeks", [crop]);
}

export function forecastNextWeek() {
  return all("SELECT * FROM pred_price_forecast WHERE horizon_weeks = 1 ORDER BY crop_name");
}

/**
 * Weekly average modal price per Monday-start week (the forecast chart's history line).
 * The SQL shifts each date back to its Monday: strftime('%w') is 0 for Sunday, so (w + 6) % 7
 * gives days since Monday. The caller drops a trailing partial week.
 */
export function weeklyHistory(crop, district) {
  const params = [crop];
  let extra = "";
  if (district) {
    extra = " AND district = ?";
    params.push(district);
  }
  return all(
    `SELECT date(date_str, '-' || ((CAST(strftime('%w', date_str) AS INTEGER) + 6) % 7) || ' days') AS week,
            ROUND(AVG(modal_price), 2) AS avg, COUNT(*) AS n
     FROM fact_prices
     WHERE crop_name = ? AND modal_price IS NOT NULL${extra}
     GROUP BY week ORDER BY week`,
    params,
  );
}

export function backtest() {
  return all("SELECT * FROM pred_backtest ORDER BY crop_name = 'ALL' DESC, crop_name, mape_pct");
}

export function districts() {
  return all(
    "SELECT district, state, lat, lon, mandi_count, delay_rate, total_trips FROM dim_district ORDER BY state, district",
  );
}

export function scoresFor(district) {
  return all("SELECT * FROM pred_crop_scores WHERE district = ? ORDER BY rank", [district]);
}

import "server-only";

import { all, one } from "./db";

/**
 * Rule-based "ask the data" agent: plain-English question -> intent + entities -> parameterised SQL.
 * Entities are matched against values read from the database, so nothing the user types reaches SQL
 * except as a bound parameter. No external AI service is involved.
 *
 * Pipeline for one question:
 *   1. loadEntities() - known crops, districts, mandis and the data date range, from the DB
 *   2. parse()        - intent (what kind of answer), entities (crop/district/mandi), time range,
 *                       grain (day/week/month) and a "top N" limit
 *   3. runAgent()     - one branch per intent builds and runs the SQL, then returns a summary,
 *                       an optional chart spec, table rows and the SQL text for transparency
 * The result is plain JSON so it can go straight to the browser (see /api/agent and AskAgent).
 */

/**
 * How a number should be displayed; the client maps these names to formatters (lib/format.ts).
 * @typedef {"qtl" | "inr" | "pct" | "signedPct" | "num" | "score"} Format
 */

/**
 * Which chart the client should draw from `chartData` (line = TimeSeries, bars = BarList, scatter = RainScatter).
 * @typedef {{ kind: "line"; name: string; format: Format; reference?: { y: number; label: string } }
 * | { kind: "bars"; format: Format }
 * | { kind: "scatter"; xLabel: string; yLabel: string }} ChartSpec
 */

/**
 * Everything the UI needs for one answer. `summary` lines may contain **bold** markers;
 * `interpreted` lists what was understood ("crop: Wheat") so users can spot misreadings.
 * @typedef {{
 *   question: string;
 *   intent: Intent;
 *   interpreted: string[];
 *   title: string;
 *   summary: string[];
 *   chart?: ChartSpec;
 *   chartData?: Record<string, unknown>[];
 *   columns: { key: string; label: string; format?: Format }[];
 *   rows: Record<string, unknown>[];
 *   sql: string;
 *   params: import("node:sqlite").SQLInputValue[];
 *   link?: { href: string; label: string };
 * }} AgentResult
 */

/**
 * @typedef {"suggest" | "forecast" | "delays" | "crash_by_crop" | "price_check" | "price_trend"
 * | "trend" | "distribution" | "correlation" | "top_n" | "summary"} Intent
 */

/**
 * Vocabulary read from the database; only these values can ever become SQL parameters.
 * @typedef {{
 *   crops: string[];
 *   districts: string[];
 *   mandis: { id: string; name: string; district: string | null }[];
 *   start: string;
 *   end: string;
 * }} Entities
 */

/**
 * The structured reading of a question. mandiIds can hold several mandis sharing a name prefix.
 * @typedef {{
 *   intent: Intent;
 *   crop?: string;
 *   district?: string;
 *   mandiIds: string[];
 *   mandiLabel?: string;
 *   from?: string;
 *   to?: string;
 *   rangeLabel?: string;
 *   grain: "day" | "week" | "month";
 *   limit: number;
 *   wantsDistricts: boolean;
 * }} Parsed
 */

// Hindi (Devanagari) and romanised Hindi/Punjabi crop names -> canonical crop name
const HINDI = {
  गेहूं: "Wheat",
  gehun: "Wheat",
  gehu: "Wheat",
  kanak: "Wheat",
  मक्का: "Maize",
  makka: "Maize",
  makki: "Maize",
  गन्ना: "Sugarcane",
  ganna: "Sugarcane",
  कपास: "Cotton",
  kapas: "Cotton",
  narma: "Cotton",
  सरसों: "Mustard",
  sarson: "Mustard",
  धान: "Rice",
  चावल: "Rice",
  dhaan: "Rice",
  dhan: "Rice",
  chawal: "Rice",
  बासमती: "Basmati",
};

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

// Whole-word, case-insensitive match ("rice" matches "rice prices" but not "price").
// esc() escapes regex special characters in names like "Nangloi Jat (New)".
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text, word) => new RegExp(`\\b${esc(word.toLowerCase())}\\b`).test(text);

// Read the vocabulary fresh per question (a few tiny queries) so a pipeline re-run is picked up immediately.
function loadEntities() {
  const crops = all("SELECT DISTINCT crop_name AS c FROM fact_prices WHERE crop_name IS NOT NULL").map((r) => r.c);
  const districts = all("SELECT DISTINCT district AS d FROM dim_mandi WHERE district IS NOT NULL").map((r) => r.d);
  const mandis = all("SELECT mandi_id AS id, mandi_name AS name, district FROM dim_mandi");
  const r = one("SELECT MIN(date_str) AS start, MAX(date_str) AS end FROM fact_arrivals");
  return { crops, districts, mandis, ...r };
}

// Date arithmetic on YYYY-MM-DD strings, done in UTC so local timezones can't shift the day.
function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Turn time phrases into a date range. Relative phrases ("last month", "past 14 days") count back
 * from the LAST DATE IN THE DATA, not today, because the data ends in Sep 2026.
 * A month name ("in July") selects that whole month of the data's year. No phrase = no date filter.
 */
function parseTime(t, e) {
  const end = e.end;
  const n = t.match(/\b(?:last|past|previous)\s+(\d+)\s+(day|week|month)s?\b/);
  if (n) {
    const k = Number(n[1]);
    const days = n[2] === "day" ? k : n[2] === "week" ? k * 7 : k * 30;
    return { from: addDays(end, -(days - 1)), to: end, rangeLabel: `last ${k} ${n[2]}${k > 1 ? "s" : ""} of data` };
  }
  if (/\b(last|past|this)\s+week\b/.test(t))
    return { from: addDays(end, -6), to: end, rangeLabel: "last 7 days of data" };
  if (/\b(last|past|this)\s+month\b/.test(t))
    return { from: addDays(end, -29), to: end, rangeLabel: "last 30 days of data" };
  if (/\b(last|past|this)\s+quarter\b/.test(t))
    return { from: addDays(end, -89), to: end, rangeLabel: "last 90 days of data" };
  if (/\b(today|latest day)\b/.test(t)) return { from: end, to: end, rangeLabel: `latest day (${end})` };
  if (/\byesterday\b/.test(t))
    return { from: addDays(end, -1), to: addDays(end, -1), rangeLabel: "day before the latest" };
  const year = end.slice(0, 4);
  for (let i = 0; i < MONTHS.length; i++) {
    const full = MONTHS[i];
    // "may" is also a verb: only treat it as the month in "in May" / "during May" / "May 2026"
    const hit =
      full === "may" ? /\b(in|during) may\b|\bmay 20\d\d\b/.test(t) : has(t, full) || has(t, full.slice(0, 3));
    if (hit) {
      const m = String(i + 1).padStart(2, "0");
      const from = `${year}-${m}-01`;
      const to = addDays(i === 11 ? `${Number(year) + 1}-01-01` : `${year}-${String(i + 2).padStart(2, "0")}-01`, -1);
      return { from, to, rangeLabel: `${full[0].toUpperCase()}${full.slice(1)} ${year}` };
    }
  }
  return {};
}

/**
 * Decide what kind of answer the question wants. Checks run in priority order and the first
 * match wins, e.g. "forecast wheat price" is a forecast even though it also mentions price,
 * and "which crops have the most crashes" is crash_by_crop rather than a crash list.
 */
function detectIntent(t) {
  if (
    /\b(suggest|recommend|what should i (grow|plant|sow)|which crops? (should|to|can) (i )?(grow|plant|sow)|best crops?( to)?( grow| plant)?)\b/.test(
      t,
    )
  )
    return "suggest";
  if (
    /\b(forecast|predict|prediction|expected price|next (week|month)|future price|price outlook|will .*price)\b/.test(t)
  )
    return "forecast";
  if (/\b(delay|delays|delayed|transit|logistics|routes?|trips?|warehouse)\b/.test(t)) return "delays";
  const crash = /\b(crash|crashes|below msp|under msp|less than msp)\b/.test(t);
  if (crash && /\b(which crops?|what crops?|by crop|per crop|most (price )?crash)/.test(t)) return "crash_by_crop";
  if (crash) return "price_check";
  if (/\b(price|prices|msp|rate|rates)\b/.test(t)) return "price_trend";
  if (/\b(rain|rainfall|weather|temperature|correlation|relationship|impact|effect)\b/.test(t)) return "correlation";
  if (/\b(trend|over time|daily|weekly|monthly|timeline|history|historical)\b/.test(t)) return "trend";
  if (/\b(distribution|breakdown|share|split|crop-?wise|by crop|across (all )?crops|proportion)\b/.test(t))
    return "distribution";
  if (/\b(top|highest|most|largest|biggest|best|busiest|lowest|least)\b/.test(t)) return "top_n";
  return "summary";
}

/**
 * Read a question into a Parsed structure: intent, time range, grain ("monthly"/"weekly"),
 * limit ("top 5"), crop, district and mandi. Mandis are matched by full name first, then
 * districts on the remaining text, then a mandi by its first word ("Tadipatri"), skipping words
 * that are district names (several mandis are named after a different district).
 */
export function parse(question, e) {
  // Hindi / Hinglish words for "price" -> English, so intent detection sees them
  const t = question.toLowerCase().replace(/भाव|दाम|\bbhav\b|\bdaam\b|\bdam\b/g, " price ");
  const p = {
    intent: detectIntent(t),
    mandiIds: [],
    grain: /\bmonthly|by month|per month\b/.test(t) ? "month" : /\bweekly|by week|per week\b/.test(t) ? "week" : "day",
    limit: Number(
      t.match(/\btop\s+(\d{1,2})\b/)?.[1] ??
        t.match(/\b(\d{1,2})\s+(?:most|highest|largest|biggest|busiest)\b/)?.[1] ??
        10,
    ),
    wantsDistricts: /\bdistricts\b/.test(t),
    ...parseTime(t, e),
  };

  // Crop: Basmati before Rice so "basmati rice" isn't read as Rice
  const sorted = [...e.crops].sort((a, b) => (a === "Basmati" ? -1 : b === "Basmati" ? 1 : 0));
  p.crop =
    sorted.find((c) => has(t, c)) ??
    Object.entries(HINDI).find(([alias]) => (/^[a-z]+$/.test(alias) ? has(t, alias) : question.includes(alias)))?.[1];

  // 1) full mandi names
  const full = e.mandis.filter((m) => t.includes(m.name.toLowerCase()));
  let rest = t;
  for (const m of full) rest = rest.replace(m.name.toLowerCase(), " ");
  // 2) districts (on what's left)
  p.district = e.districts.find((d) => has(rest, d));
  // 3) mandi by first word ("tadipatri mandi"), skipping words that are district names
  const partial = full.length
    ? []
    : e.mandis.filter((m) => {
        const w = m.name.split(" ")[0].toLowerCase();
        return w.length > 3 && !e.districts.some((d) => d.toLowerCase() === w) && has(rest, w);
      });
  const mandis = full.length ? full : partial;
  if (mandis.length) {
    p.mandiIds = mandis.map((m) => m.id);
    p.mandiLabel = mandis.map((m) => m.name).join(" / ");
  }
  return p;
}

/* ── SQL helpers ─────────────────────────────────────────────────────── */

/**
 * WHERE fragments for the parsed entities. `cols` names the column each filter applies to in the
 * current query (a missing column = that filter doesn't apply). Returns both forms: `where` to start
 * a clause and `and` to extend one, plus the bound parameters in matching order.
 */
function filters(p, cols) {
  const parts = [];
  const params = [];
  if (cols.date && p.from) {
    parts.push(`${cols.date} >= ?`);
    params.push(p.from);
  }
  if (cols.date && p.to) {
    parts.push(`${cols.date} <= ?`);
    params.push(p.to);
  }
  if (cols.crop && p.crop) {
    parts.push(`${cols.crop} = ?`);
    params.push(p.crop);
  }
  if (cols.district && p.district) {
    parts.push(`${cols.district} = ?`);
    params.push(p.district);
  }
  if (cols.mandi && p.mandiIds.length) {
    parts.push(`${cols.mandi} IN (${p.mandiIds.map(() => "?").join(",")})`);
    params.push(...p.mandiIds);
  }
  return {
    where: parts.length ? `WHERE ${parts.join(" AND ")}` : "",
    and: parts.length ? `AND ${parts.join(" AND ")}` : "",
    params,
  };
}

// Column mapping for arrivals queries (a = fact_arrivals, m = dim_mandi) and text formatters for summaries
const ARR = { date: "a.date_str", crop: "a.crop_name", district: "m.district", mandi: "a.mandi_id" };
const fmtQ = (n) => `${Math.round(n).toLocaleString("en-IN")} qtl`;
const fmtR = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const fmtP = (n, d = 1) => `${n.toFixed(d)}%`;

// Pearson correlation coefficient r (-1..1) between two equal-length series; NaN if under 3 points.
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return NaN;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0,
    sxx = 0,
    syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

// SQL expression that buckets a date column: first of the month, Monday of the week, or the day itself.
function grainExpr(col, grain) {
  if (grain === "month") return `strftime('%Y-%m-01', ${col})`;
  if (grain === "week") return `date(${col}, '-' || ((CAST(strftime('%w', ${col}) AS INTEGER) + 6) % 7) || ' days')`;
  return col;
}

/* ── Main entry ──────────────────────────────────────────────────────── */

/**
 * Answer one question. Each `case` below handles one intent: it builds parameterised SQL with the
 * relevant filters, runs it, and writes a short summary. When a question includes something a
 * source can't filter on (e.g. a crop for route delays), the summary says it was ignored.
 */
export function runAgent(question) {
  const e = loadEntities();
  const p = parse(question, e);
  const where = [p.mandiLabel ?? p.district, p.crop].filter(Boolean).join(" · ");
  const interpreted = [
    `intent: ${p.intent.replace("_", " ")}`,
    p.crop && `crop: ${p.crop}`,
    p.district && `district: ${p.district}`,
    p.mandiLabel && `mandi: ${p.mandiLabel}`,
    p.rangeLabel && `period: ${p.rangeLabel}`,
  ].filter(Boolean);
  const base = { question, intent: p.intent, interpreted };

  switch (p.intent) {
    // "What should I grow in X?" -> that district's crop ranking (needs a district or mandi)
    case "suggest": {
      const district =
        p.district ??
        (p.mandiIds.length ? (e.mandis.find((m) => m.id === p.mandiIds[0])?.district ?? undefined) : undefined);
      if (!district) {
        return {
          ...base,
          title: "Crop suggestions",
          columns: [],
          rows: [],
          sql: "",
          params: [],
          summary: [
            'Tell me a district, for example **"what should I grow in Sirsa"**, or use your location on the Crop suggestions page.',
          ],
          link: { href: "/suggest", label: "Open crop suggestions" },
        };
      }
      const sql = `SELECT rank, crop_name AS crop, score, margin_pct, prob_below_msp * 100 AS below_msp_pct, confidence
                   FROM pred_crop_scores WHERE district = ? ORDER BY rank`;
      const rows = all(sql, [district]);
      const top = rows[0];
      const close = rows.length > 1 && Number(rows[0].score) - Number(rows[1].score) < 3;
      return {
        ...base,
        title: `Crop suggestions · ${district}`,
        sql,
        params: [district],
        summary: [
          `Best market outlook in **${district}**: **${top.crop}** (score ${Number(top.score).toFixed(1)}/100${close ? `, a close call with **${rows[1].crop}**` : ""}).`,
          `Expected ${fmtP(Number(top.margin_pct))} above MSP, with a ${fmtP(Number(top.below_msp_pct), 0)} chance a sale lands below MSP.`,
          "This is a market ranking only: it doesn't account for soil, water, season or costs.",
        ],
        chart: { kind: "bars", format: "score" },
        chartData: rows.map((r) => ({ name: r.crop, value: Number(r.score) })),
        columns: [
          { key: "rank", label: "#" },
          { key: "crop", label: "Crop" },
          { key: "score", label: "Score", format: "score" },
          { key: "margin_pct", label: "vs MSP", format: "signedPct" },
          { key: "below_msp_pct", label: "Below MSP", format: "pct" },
          { key: "confidence", label: "Confidence" },
        ],
        rows,
        link: { href: `/suggest?district=${encodeURIComponent(district)}`, label: `Full breakdown for ${district}` },
      };
    }

    // "Forecast wheat" -> 4-week forecast for one crop; no crop -> next week for every crop
    case "forecast": {
      const crop = p.crop;
      const sql = `SELECT crop_name AS crop, week_start, forecast_price, price_p10, price_p90, msp, prob_below_msp * 100 AS below_msp_pct
                   FROM pred_price_forecast WHERE ${crop ? "crop_name = ?" : "horizon_weeks = 1"} ORDER BY ${crop ? "horizon_weeks" : "crop_name"}`;
      const params = crop ? [crop] : [];
      const rows = all(sql, params);
      const r0 = rows[0];
      const summary = crop
        ? [
            `**${crop}** is expected around **${fmtR(Number(r0.forecast_price))}/qtl** for the four weeks from ${r0.week_start}, against an MSP of ${fmtR(Number(r0.msp))}.`,
            `8 in 10 sales should land between ${fmtR(Number(r0.price_p10))} and ${fmtR(Number(r0.price_p90))}; about ${fmtP(Number(r0.below_msp_pct), 0)} would be below MSP.`,
            p.district
              ? `Prices don't differ measurably between districts in this data, so ${p.district} gets the same forecast as everywhere else.`
              : "",
          ].filter(Boolean)
        : ["Next week's expected price for every crop. Name a crop for its 4-week view."];
      return {
        ...base,
        title: crop ? `Price forecast · ${crop}` : "Price forecast · all crops",
        sql,
        params,
        summary,
        rows,
        // One crop's forecast is flat (same value each week), so its table says more than a chart
        chart: crop ? undefined : { kind: "bars", format: "inr" },
        chartData: crop ? undefined : rows.map((r) => ({ name: String(r.crop), value: Number(r.forecast_price) })),
        columns: [
          { key: crop ? "week_start" : "crop", label: crop ? "Week of" : "Crop" },
          { key: "forecast_price", label: "Expected", format: "inr" },
          { key: "price_p10", label: "Low (10%)", format: "inr" },
          { key: "price_p90", label: "High (90%)", format: "inr" },
          { key: "msp", label: "MSP", format: "inr" },
          { key: "below_msp_pct", label: "Below MSP", format: "pct" },
        ],
        link: { href: `/forecast${crop ? `?crop=${encodeURIComponent(crop)}` : ""}`, label: "Open price forecast" },
      };
    }

    // Worst routes by delay rate (routes with 12+ trips), or worst districts if "districts" is mentioned
    case "delays": {
      const f = filters(p, { district: "m.district", mandi: "t.mandi_id" });
      const byDistrict = p.wantsDistricts;
      const sql = byDistrict
        ? `SELECT m.district AS name, SUM(t.delayed_trips) AS delayed, SUM(t.total_trips) AS trips,
                  SUM(t.delayed_trips) * 100.0 / SUM(t.total_trips) AS rate
           FROM vw_transit_delays t LEFT JOIN dim_mandi m ON t.mandi_id = m.mandi_id
           WHERE m.district IS NOT NULL ${f.and} GROUP BY m.district ORDER BY rate DESC LIMIT ?`
        : `SELECT m.mandi_name AS name, t.destination_warehouse AS warehouse, t.delayed_trips AS delayed, t.total_trips AS trips,
                  t.delay_rate * 100 AS rate, t.avg_transit_hours AS avg_hours
           FROM vw_transit_delays t LEFT JOIN dim_mandi m ON t.mandi_id = m.mandi_id
           WHERE t.total_trips >= 12 ${f.and} ORDER BY t.delay_rate DESC LIMIT ?`;
      const params = [...f.params, p.limit];
      const rows = all(sql, params);
      const tot = one(
        `SELECT SUM(t.delayed_trips) AS d, SUM(t.total_trips) AS t FROM vw_transit_delays t LEFT JOIN dim_mandi m ON t.mandi_id = m.mandi_id ${f.where}`,
        f.params,
      );
      return {
        ...base,
        title: `Transport delays${where ? ` · ${where}` : ""}`,
        sql,
        params,
        rows,
        summary: [
          `Overall **${fmtP((tot.d / tot.t) * 100)}** of ${tot.t.toLocaleString("en-IN")} trips were delayed (over 1.5× the route's average transit time).`,
          rows[0]
            ? `Worst ${byDistrict ? "district" : "route"}: **${rows[0].name}${rows[0].warehouse ? ` → ${rows[0].warehouse}` : ""}** at ${fmtP(Number(rows[0].rate))}.`
            : "No routes matched.",
          p.crop || p.from ? "Route data has no crop or date, so those parts of the question were ignored." : "",
        ].filter(Boolean),
        chart: { kind: "bars", format: "pct" },
        chartData: rows.map((r) => ({
          name: r.warehouse ? `${r.name} → ${r.warehouse}` : String(r.name),
          value: Number(r.rate),
        })),
        columns: [
          { key: "name", label: byDistrict ? "District" : "Mandi" },
          ...(byDistrict ? [] : [{ key: "warehouse", label: "Warehouse" }]),
          { key: "trips", label: "Trips", format: "num" },
          { key: "delayed", label: "Delayed", format: "num" },
          { key: "rate", label: "Delay rate", format: "pct" },
        ],
      };
    }

    // Count and share of below-MSP sales per crop
    case "crash_by_crop": {
      const f = filters(p, { date: "v.date", district: "v.district", mandi: "v.mandi_id" });
      const sql = `SELECT v.crop_name AS name, SUM(v.is_price_crash) AS crashes, COUNT(*) AS records,
                          SUM(v.is_price_crash) * 100.0 / COUNT(*) AS share
                   FROM vw_price_vs_msp v ${f.where} GROUP BY v.crop_name ORDER BY crashes DESC`;
      const rows = all(sql, f.params);
      return {
        ...base,
        title: "Price crashes by crop",
        sql,
        params: f.params,
        rows,
        summary: [
          `**${rows[0]?.name}** has the most sales below MSP: **${Number(rows[0]?.crashes).toLocaleString("en-IN")}** (${fmtP(Number(rows[0]?.share))} of its price records).`,
          `Rates are similar across crops (${fmtP(Math.min(...rows.map((r) => Number(r.share))))}–${fmtP(Math.max(...rows.map((r) => Number(r.share))))}), so counts mostly follow how many records each crop has.`,
        ],
        chart: { kind: "bars", format: "num" },
        chartData: rows.map((r) => ({ name: r.name, value: Number(r.crashes) })),
        columns: [
          { key: "name", label: "Crop" },
          { key: "crashes", label: "Below MSP", format: "num" },
          { key: "records", label: "Records", format: "num" },
          { key: "share", label: "Share", format: "pct" },
        ],
      };
    }

    // List of below-MSP sales, deepest (by %) first, at least 20 rows
    case "price_check": {
      const f = filters(p, { date: "v.date", crop: "v.crop_name", district: "v.district", mandi: "v.mandi_id" });
      const sql = `SELECT v.date AS date, v.mandi_name AS mandi, v.crop_name AS crop, v.modal_price AS modal, v.msp AS msp,
                          v.price_deviation * 100.0 / v.msp AS gap_pct
                   FROM vw_price_vs_msp v WHERE v.is_price_crash = 1 ${f.and}
                   ORDER BY v.price_deviation * 1.0 / v.msp ASC LIMIT ?`;
      const params = [...f.params, Math.max(p.limit, 20)];
      const rows = all(sql, params);
      const cnt = one(
        `SELECT SUM(v.is_price_crash) AS n, COUNT(*) AS total FROM vw_price_vs_msp v ${f.where}`,
        f.params,
      );
      return {
        ...base,
        title: `Price crashes${where ? ` · ${where}` : ""}`,
        sql,
        params,
        rows,
        summary: [
          `**${(cnt.n ?? 0).toLocaleString("en-IN")}** of ${cnt.total.toLocaleString("en-IN")} price records were below MSP (${fmtP(((cnt.n ?? 0) / Math.max(cnt.total, 1)) * 100)}).`,
          rows[0]
            ? `Worst: **${rows[0].crop}** at ${rows[0].mandi} on ${rows[0].date}, ${fmtP(Number(rows[0].gap_pct))} vs MSP.`
            : "",
          "Showing the deepest crashes first.",
        ].filter(Boolean),
        columns: [
          { key: "date", label: "Date" },
          { key: "mandi", label: "Mandi" },
          { key: "crop", label: "Crop" },
          { key: "modal", label: "Modal", format: "inr" },
          { key: "msp", label: "MSP", format: "inr" },
          { key: "gap_pct", label: "vs MSP", format: "signedPct" },
        ],
      };
    }

    // Price over time: rupees vs MSP for one crop; % gap to MSP when no crop is named
    // (different crops' rupee prices can't be averaged meaningfully)
    case "price_trend": {
      const f = filters(p, { date: "v.date", crop: "v.crop_name", district: "v.district", mandi: "v.mandi_id" });
      const g = grainExpr("v.date", p.grain);
      if (p.crop) {
        const sql = `SELECT ${g} AS date, AVG(v.modal_price) AS value, MAX(v.msp) AS msp
                     FROM vw_price_vs_msp v WHERE v.modal_price IS NOT NULL ${f.and} GROUP BY 1 ORDER BY 1`;
        const rows = all(sql, f.params);
        const avg = rows.reduce((s, r) => s + r.value, 0) / Math.max(rows.length, 1);
        const msp = rows[0]?.msp ?? 0;
        return {
          ...base,
          title: `${p.crop} price vs MSP${where && where !== p.crop ? ` · ${where}` : ""}`,
          sql,
          params: f.params,
          rows: rows.map((r) => ({ date: r.date, value: r.value })),
          summary: rows.length
            ? [
                `Average modal price **${fmtR(avg)}** against an MSP of **${fmtR(msp)}** (${fmtP(((avg - msp) / msp) * 100)} above).`,
                `${rows.length} ${p.grain === "day" ? "days" : `${p.grain}s`} of data.`,
              ]
            : ["No prices matched."],
          chart: {
            kind: "line",
            name: "avg modal price",
            format: "inr",
            reference: { y: msp, label: `MSP ${fmtR(msp)}` },
          },
          chartData: rows.map((r) => ({ date: r.date, value: r.value })),
          columns: [
            { key: "date", label: "Date" },
            { key: "value", label: "Avg modal price", format: "inr" },
          ],
          link: { href: `/forecast?crop=${encodeURIComponent(p.crop)}`, label: `${p.crop} price forecast` },
        };
      }
      const sql = `SELECT ${g} AS date, AVG((v.modal_price - v.msp) * 100.0 / v.msp) AS value
                   FROM vw_price_vs_msp v WHERE v.modal_price IS NOT NULL AND v.msp > 0 ${f.and} GROUP BY 1 ORDER BY 1`;
      const rows = all(sql, f.params);
      const avg = rows.reduce((s, r) => s + r.value, 0) / Math.max(rows.length, 1);
      return {
        ...base,
        title: `Price vs MSP, all crops${where ? ` · ${where}` : ""}`,
        sql,
        params: f.params,
        rows,
        summary: [
          `On average prices sat **${fmtP(avg)}** above MSP. Crops are compared as % of their own MSP; name a crop for rupee prices.`,
        ],
        chart: { kind: "line", name: "% vs MSP", format: "signedPct", reference: { y: 0, label: "MSP" } },
        chartData: rows,
        columns: [
          { key: "date", label: "Date" },
          { key: "value", label: "Avg % vs MSP", format: "signedPct" },
        ],
      };
    }

    // Arrival volume over time, by day, week or month
    case "trend": {
      const f = filters(p, ARR);
      const g = grainExpr("a.date_str", p.grain);
      const sql = `SELECT ${g} AS date, SUM(a.arrival_quantity_qtl) AS value
                   FROM fact_arrivals a LEFT JOIN dim_mandi m ON a.mandi_id = m.mandi_id ${f.where} GROUP BY 1 ORDER BY 1`;
      const rows = all(sql, f.params);
      const total = rows.reduce((s, r) => s + r.value, 0);
      const first = rows[0]?.value ?? 0;
      const last = rows.at(-1)?.value ?? 0;
      return {
        ...base,
        title: `${p.grain === "day" ? "Daily" : p.grain === "week" ? "Weekly" : "Monthly"} arrivals${where ? ` · ${where}` : ""}`,
        sql,
        params: f.params,
        rows,
        summary: rows.length
          ? [
              `Total **${fmtQ(total)}** over ${rows.length} ${p.grain === "day" ? "days" : `${p.grain}s`}; average **${fmtQ(total / rows.length)}** per ${p.grain}.`,
              rows.length > 1 && first > 0
                ? `First to last ${p.grain}: ${last >= first ? "up" : "down"} ${fmtP(Math.abs(((last - first) / first) * 100))}.`
                : "",
            ].filter(Boolean)
          : ["No arrivals matched."],
        chart: { kind: "line", name: "arrivals", format: "qtl" },
        chartData: rows,
        columns: [
          { key: "date", label: p.grain === "day" ? "Date" : `${p.grain[0].toUpperCase()}${p.grain.slice(1)} of` },
          { key: "value", label: "Arrivals", format: "qtl" },
        ],
      };
    }

    // Breakdown by crop (quantity, or farmer visits if "farmer" is mentioned). The crop filter is
    // deliberately dropped: a breakdown of one crop would be a single bar.
    case "distribution": {
      const f = filters(p, { ...ARR, crop: undefined });
      const farmersMetric = /\bfarmers?\b/.test(question.toLowerCase());
      const col = farmersMetric ? "a.farmer_count" : "a.arrival_quantity_qtl";
      const sql = `SELECT a.crop_name AS name, SUM(${col}) AS value
                   FROM fact_arrivals a LEFT JOIN dim_mandi m ON a.mandi_id = m.mandi_id ${f.where}
                   GROUP BY a.crop_name ORDER BY value DESC`;
      const rows = all(sql, f.params);
      const total = rows.reduce((s, r) => s + r.value, 0);
      const fmt = farmersMetric ? (n) => `${Math.round(n).toLocaleString("en-IN")} farmer visits` : fmtQ;
      return {
        ...base,
        title: `${farmersMetric ? "Farmer visits" : "Arrivals"} by crop${where ? ` · ${where}` : ""}`,
        sql,
        params: f.params,
        rows: rows.map((r) => ({ ...r, share: (r.value / total) * 100 })),
        summary: [
          `**${rows[0]?.name}** leads with ${fmt(rows[0]?.value ?? 0)} (${fmtP(((rows[0]?.value ?? 0) / total) * 100)} of ${fmt(total)}).`,
        ],
        chart: { kind: "bars", format: farmersMetric ? "num" : "qtl" },
        chartData: rows,
        columns: [
          { key: "name", label: "Crop" },
          { key: "value", label: farmersMetric ? "Farmer visits" : "Arrivals", format: farmersMetric ? "num" : "qtl" },
          { key: "share", label: "Share", format: "pct" },
        ],
      };
    }

    // Rainfall (or temperature) vs daily arrivals per mandi-day, with Pearson r.
    // Only the first 200 rows go in the table; the chart gets all points.
    case "correlation": {
      const metric = /\btemp|temperature|heat\b/.test(question.toLowerCase()) ? "max_temp_c" : "total_rainfall_mm";
      const label = metric === "max_temp_c" ? "Max temperature (°C)" : "Rainfall (mm)";
      const f = filters(p, { date: "w.date", district: "m.district", mandi: "w.mandi_id" });
      const sql = `SELECT w.${metric} AS x, w.daily_arrivals_qtl AS y, w.date AS date, w.mandi_name AS mandi
                   FROM vw_weather_impact w LEFT JOIN dim_mandi m ON w.mandi_id = m.mandi_id
                   WHERE w.${metric} IS NOT NULL AND w.daily_arrivals_qtl IS NOT NULL ${f.and}`;
      const rows = all(sql, f.params);
      const r = pearson(
        rows.map((d) => d.x),
        rows.map((d) => d.y),
      );
      const strength = Number.isNaN(r)
        ? "not measurable"
        : Math.abs(r) >= 0.5
          ? "strong"
          : Math.abs(r) >= 0.3
            ? "moderate"
            : Math.abs(r) >= 0.1
              ? "weak"
              : "no meaningful";
      return {
        ...base,
        title: `${label.split(" (")[0]} vs daily arrivals${where ? ` · ${where}` : ""}`,
        sql,
        params: f.params,
        rows: rows.slice(0, 200),
        summary: [
          `${rows.length.toLocaleString("en-IN")} mandi-days with weather data. Correlation **r = ${Number.isNaN(r) ? "n/a" : r.toFixed(2)}**: ${strength} relationship.`,
          "Correlation isn't causation; weather is matched to all crops at a mandi.",
          p.crop ? "The crop part of the question was ignored, because weather isn't recorded per crop." : "",
        ].filter(Boolean),
        chart: { kind: "scatter", xLabel: label, yLabel: "Daily arrivals (qtl)" },
        chartData: rows,
        columns: [
          { key: "date", label: "Date" },
          { key: "mandi", label: "Mandi" },
          { key: "x", label: label, format: "num" },
          { key: "y", label: "Arrivals", format: "qtl" },
        ],
      };
    }

    // Top (or bottom) N mandis, or districts, by arrival volume
    case "top_n": {
      const f = filters(p, ARR);
      const lowest = /\b(lowest|least|smallest)\b/.test(question.toLowerCase());
      const key = p.wantsDistricts ? "m.district" : "m.mandi_name";
      const sql = `SELECT ${key} AS name, SUM(a.arrival_quantity_qtl) AS value
                   FROM fact_arrivals a LEFT JOIN dim_mandi m ON a.mandi_id = m.mandi_id
                   ${f.where ? `${f.where} AND` : "WHERE"} ${key} IS NOT NULL
                   GROUP BY ${key} ORDER BY value ${lowest ? "ASC" : "DESC"} LIMIT ?`;
      const params = [...f.params, p.limit];
      const rows = all(sql, params);
      return {
        ...base,
        title: `${lowest ? "Bottom" : "Top"} ${p.limit} ${p.wantsDistricts ? "districts" : "mandis"} by arrivals${where ? ` · ${where}` : ""}`,
        sql,
        params,
        rows,
        summary: rows[0]
          ? [`**${rows[0].name}** ${lowest ? "has the least" : "leads"} with ${fmtQ(rows[0].value)}.`]
          : ["No arrivals matched."],
        chart: { kind: "bars", format: "qtl" },
        chartData: rows,
        columns: [
          { key: "name", label: p.wantsDistricts ? "District" : "Mandi" },
          { key: "value", label: "Arrivals", format: "qtl" },
        ],
      };
    }

    // Anything else: an overview table of arrivals, farmer visits and active mandis per crop
    default: {
      const f = filters(p, ARR);
      const sql = `SELECT a.crop_name AS name, SUM(a.arrival_quantity_qtl) AS value, SUM(a.farmer_count) AS farmers,
                          COUNT(DISTINCT a.mandi_id) AS mandis
                   FROM fact_arrivals a LEFT JOIN dim_mandi m ON a.mandi_id = m.mandi_id ${f.where}
                   GROUP BY a.crop_name ORDER BY value DESC`;
      const rows = all(sql, f.params);
      const total = rows.reduce((s, r) => s + r.value, 0);
      const farmers = rows.reduce((s, r) => s + (r.farmers ?? 0), 0);
      return {
        ...base,
        title: `Overview${where ? ` · ${where}` : ""}`,
        sql,
        params: f.params,
        rows,
        summary: [
          `**${fmtQ(total)}** arrived from **${Math.round(farmers).toLocaleString("en-IN")}** farmer visits across ${rows.length} crop${rows.length === 1 ? "" : "s"}.`,
        ],
        chart: { kind: "bars", format: "qtl" },
        chartData: rows,
        columns: [
          { key: "name", label: "Crop" },
          { key: "value", label: "Arrivals", format: "qtl" },
          { key: "farmers", label: "Farmers", format: "num" },
          { key: "mandis", label: "Mandis", format: "num" },
        ],
      };
    }
  }
}

"use client";

// Recharts-based charts (client-side: they measure their container and handle hover).
// Colours come from CSS variables (--series-1 etc.), so charts follow the light/dark theme
// with no extra code. Number formats are passed by name (FormatKey) because Server Components
// can't pass functions to Client Components.

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compact, day, FORMATTERS, monthTick } from "@/lib/format";

// Shared axis styling: hairline axes and muted labels so the data stands out
const AXIS = { stroke: "var(--hairline)", tick: { fill: "var(--muted)", fontSize: 11 }, tickLine: false };

/** @typedef {{ key: string; name: string; value: string; dashed?: boolean }} TipRow */

// Custom tooltip: value first (bold), then the series name, keyed by a short line in the
// series colour (dashed for reference lines and forecasts).
function Tip({ title, rows }) {
  return (
    <div className="tip">
      <div className="t">{title}</div>
      {rows.map((r) => (
        <div className="row" key={r.name}>
          <span
            className="key"
            style={{
              background: r.dashed ? "transparent" : r.key,
              borderTop: r.dashed ? `2px dashed ${r.key}` : undefined,
            }}
          />
          <span className="v">{r.value}</span>
          <span className="n">{r.name}</span>
        </div>
      ))}
    </div>
  );
}

/* ── Time series: one series + optional reference line (e.g. MSP) ─────── */
// Straight segments (not smoothed curves) so sparse data isn't exaggerated; a light wash under
// the line; a crosshair tooltip that shows the value and the reference value for that date.

export function TimeSeries({ data, name, format, reference, height = 280 }) {
  if (!data.length) return <div className="empty">No data for the selected filters.</div>;
  const fmt = FORMATTERS[format];
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 16, right: 16, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="date" {...AXIS} tickFormatter={monthTick} minTickGap={40} />
          <YAxis
            {...AXIS}
            tickFormatter={(v) =>
              format === "pct" || format === "signedPct" ? `${v}%` : format === "inr" ? `₹${compact(v)}` : compact(v)
            }
            width={56}
            domain={["auto", "auto"]}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted)", strokeWidth: 1 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <Tip
                  title={day(String(label))}
                  rows={[
                    { key: "var(--series-1)", name, value: fmt(Number(payload[0].value)) },
                    ...(reference
                      ? [{ key: "var(--ink-2)", name: reference.label, value: fmt(reference.y), dashed: true }]
                      : []),
                  ]}
                />
              ) : null
            }
          />
          <Area type="linear" dataKey="value" stroke="none" fill="var(--series-1-wash)" isAnimationActive={false} />
          <Line
            type="linear"
            dataKey="value"
            name={name}
            stroke="var(--series-1)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2, fill: "var(--series-1)" }}
            isAnimationActive={false}
          />
          {reference && (
            <ReferenceLine
              y={reference.y}
              stroke="var(--ink-2)"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              label={{ value: reference.label, position: "insideTopRight", fill: "var(--ink-2)", fontSize: 11 }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── Scatter: rainfall vs arrivals ──────────────────────────────────── */
// One semi-transparent dot per mandi-day; overlapping dots darken, which shows where points cluster.

export function RainScatter({ points, height = 300 }) {
  if (!points.length) return <div className="empty">No weather-matched arrivals for the selected filters.</div>;
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <ScatterChart margin={{ top: 16, right: 16, bottom: 20, left: 4 }}>
          <CartesianGrid stroke="var(--grid)" />
          <XAxis
            type="number"
            dataKey="rain"
            name="Rainfall"
            {...AXIS}
            tickFormatter={(v) => compact(v)}
            label={{
              value: "Daily rainfall (mm)",
              position: "insideBottom",
              offset: -12,
              fill: "var(--muted)",
              fontSize: 11,
            }}
          />
          <YAxis type="number" dataKey="qtl" name="Arrivals" {...AXIS} tickFormatter={(v) => compact(v)} width={56} />
          <Tooltip
            cursor={false}
            content={({ active, payload }) => {
              const p = active && payload?.length ? payload[0].payload : null;
              return p ? (
                <Tip
                  title={`${p.mandi} · ${day(p.date)}`}
                  rows={[
                    { key: "var(--series-1)", name: "arrivals", value: `${compact(p.qtl)} qtl` },
                    { key: "var(--series-1)", name: "rainfall", value: `${p.rain} mm` },
                  ]}
                />
              ) : null;
            }}
          />
          <Scatter
            data={points}
            fill="var(--series-1)"
            fillOpacity={0.55}
            stroke="var(--card)"
            strokeWidth={1}
            isAnimationActive={false}
          />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── Forecast: weekly history + forecast with 80% sale-price range ───── */

// One x-axis point (a week). History weeks set `actual`; forecast weeks set `forecast` and `range`
// (the 80% sale-price band as [low, high], which Recharts draws as a band between two values).
// The page also gives the last actual week a `forecast` value so the dashed line joins the solid one.
/**
 * @typedef {{
 *   week: string;
 *   actual?: number;
 *   forecast?: number;
 *   range?: [number, number];
 * }} ForecastPoint
 */

export function ForecastChart({ data, msp, height = 320 }) {
  const inr = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 16, right: 16, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="week" {...AXIS} tickFormatter={monthTick} minTickGap={36} />
          <YAxis {...AXIS} width={64} tickFormatter={(v) => compact(v)} domain={["auto", "auto"]} />
          <Tooltip
            cursor={{ stroke: "var(--muted)", strokeWidth: 1 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload;
              const rows = [];
              if (p.actual != null)
                rows.push({ key: "var(--series-1)", name: "weekly average (actual)", value: inr(p.actual) });
              if (p.forecast != null)
                rows.push({ key: "var(--series-1)", name: "forecast", value: inr(p.forecast), dashed: true });
              if (p.range)
                rows.push({
                  key: "var(--series-1-wash)",
                  name: "80% of sales between",
                  value: `${inr(p.range[0])}–${inr(p.range[1])}`,
                });
              rows.push({ key: "var(--ink-2)", name: "MSP", value: inr(msp), dashed: true });
              return <Tip title={`Week of ${day(String(label))}`} rows={rows} />;
            }}
          />
          <Area dataKey="range" stroke="none" fill="var(--series-1-wash)" fillOpacity={1} isAnimationActive={false} />
          <Line
            dataKey="actual"
            stroke="var(--series-1)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
          <Line
            dataKey="forecast"
            stroke="var(--series-1)"
            strokeWidth={2}
            strokeDasharray="6 4"
            dot={{ r: 4, stroke: "var(--card)", strokeWidth: 2, fill: "var(--series-1)" }}
            isAnimationActive={false}
          />
          <ReferenceLine
            y={msp}
            stroke="var(--ink-2)"
            strokeDasharray="5 4"
            strokeWidth={1.5}
            label={{
              value: `MSP ₹${msp.toLocaleString("en-IN")}`,
              position: "insideBottomLeft",
              fill: "var(--ink-2)",
              fontSize: 11,
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

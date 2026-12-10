// Price forecast (/forecast?crop=Wheat): headline forecast KPIs for one crop, the history +
// forecast chart, next week for all crops, and the backtest accuracy tables.
// All numbers come from tables written by src/analytics/build_predictions.py.
import { Suspense } from "react";
import { connection } from "next/server";

import { ForecastChart } from "@/components/charts";
import SelectNav from "@/components/SelectNav";
import { DataTable, Kpi, MissingPredictions, Section, TableView } from "@/components/ui";
import {
  backtest,
  forecastCrops,
  forecastFor,
  forecastNextWeek,
  hasPredictions,
  weeklyHistory,
} from "@/lib/predictions";
import { day, dec2, inr, pct, signedPct } from "@/lib/format";

export const metadata = { title: "Price forecast · Krishi Intelligence" };

// Human-readable names for the method keys stored in pred_backtest
const METHOD_LABEL = {
  long_run_mean: "Long-run average",
  moving_avg_4wk: "4-week moving average",
  naive_last_week: "Same as last week (baseline)",
};

export default function Page(props) {
  return (
    <Suspense fallback={<p className="lede">Loading forecasts…</p>}>
      <Forecast searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Forecast({ searchParams }) {
  const raw = await searchParams;
  await connection();
  if (!hasPredictions()) return <MissingPredictions />;

  const crops = forecastCrops();
  const crop =
    typeof raw.crop === "string" && crops.includes(raw.crop) ? raw.crop : crops.includes("Wheat") ? "Wheat" : crops[0];
  const fc = forecastFor(crop);
  const first = fc[0];
  const history = weeklyHistory(crop);
  // Drop a trailing partial week (its 7 days don't all fall on or before the last data date)
  const end = new Date(`${first.data_through}T00:00:00Z`).getTime();
  const fullWeeks = history.filter((h) => new Date(`${h.week}T00:00:00Z`).getTime() + 6 * 86400000 <= end);

  const points = [
    ...fullWeeks.map((h) => ({ week: h.week, actual: h.avg })),
    ...fc.map((r) => ({ week: r.week_start, forecast: r.forecast_price, range: [r.price_p10, r.price_p90] })),
  ];
  // Join the forecast line to the last actual point
  const lastActual = fullWeeks.at(-1);
  if (lastActual) {
    const idx = points.findIndex((p) => p.week === lastActual.week);
    points[idx] = { ...points[idx], forecast: lastActual.avg };
  }

  const bt = backtest();
  const overall = bt.filter((r) => r.crop_name === "ALL");
  const selected = overall.find((r) => r.is_selected);
  const naive = overall.find((r) => r.method === "naive_last_week");
  const cropBt = bt.filter((r) => r.crop_name === crop);
  const cropSel = cropBt.find((r) => r.is_selected);
  const next = forecastNextWeek();

  return (
    <>
      <Section
        title="Price forecast"
        lede={
          <>
            Expected wholesale modal price for the four weeks after the data ends ({day(first.data_through)}). Over
            Jan–Sep 2026, prices showed no trend or seasonal pattern and no measurable difference between districts, so
            each crop is forecast from its long-run level, the method that tested most accurate.
          </>
        }
      >
        <div className="filters">
          <SelectNav
            id="crop"
            label="Crop"
            param="crop"
            value={crop}
            path="/forecast"
            options={crops.map((c) => ({ value: c, label: c }))}
          />
        </div>

        <div className="kpis" style={{ marginTop: 20 }}>
          <Kpi
            label={`Expected price · week of ${day(first.week_start)}`}
            value={inr(first.forecast_price)}
            unit="/qtl"
            note={`MSP ${inr(first.msp)} · ${signedPct(((first.forecast_price - first.msp) / first.msp) * 100)} vs MSP`}
          />
          <Kpi
            label="Likely sale range (80%)"
            value={`${inr(first.price_p10)}–${inr(first.price_p90)}`}
            note="8 in 10 individual mandi sales expected inside this range"
          />
          <Kpi
            label="Chance a sale is below MSP"
            value={pct(first.prob_below_msp * 100, 0)}
            status={
              first.prob_below_msp >= 0.35 ? { kind: "critical", text: "High risk of selling under MSP" } : undefined
            }
            note="Share of sales in the expected range below MSP"
          />
          <Kpi
            label="Forecast confidence"
            value={first.confidence === "low" ? "Low" : "Normal"}
            note={`${first.n_obs.toLocaleString("en-IN")} price records${cropSel ? ` · typical error ±${pct(cropSel.mape_pct)}` : ""}`}
          />
        </div>

        <div className="card" style={{ marginTop: 24 }}>
          <div className="fig-title">
            Fig. 05 — {crop}: weekly average price (solid) and 4-week forecast (dashed), with 80% sale-price range
          </div>
          <ForecastChart data={points} msp={first.msp} />
          <TableView
            rows={fc}
            summary="View forecast as table"
            columns={[
              { key: "week_start", label: "Week of", format: (v) => day(String(v)) },
              { key: "forecast_price", label: "Expected (₹/qtl)", num: true, format: (v) => inr(Number(v)) },
              { key: "price_p10", label: "Low (10%)", num: true, format: (v) => inr(Number(v)) },
              { key: "price_p90", label: "High (90%)", num: true, format: (v) => inr(Number(v)) },
              { key: "prob_below_msp", label: "Chance below MSP", num: true, format: (v) => pct(Number(v) * 100, 0) },
            ]}
          />
          <p className="fig-note">
            The forecast is flat because the data shows no trend to extend. Treat it as &ldquo;the price level this crop
            has held all year&rdquo;, not a prediction of a turning point.
          </p>
        </div>
      </Section>

      <Section title="All crops · next week">
        <div className="card">
          <DataTable
            rows={next}
            columns={[
              { key: "crop_name", label: "Crop" },
              { key: "forecast_price", label: "Expected (₹/qtl)", num: true, format: (v) => inr(Number(v)) },
              { key: "msp", label: "MSP", num: true, format: (v) => inr(Number(v)) },
              {
                key: "forecast_price",
                label: "vs MSP",
                num: true,
                format: (_v, r) => signedPct(((r.forecast_price - r.msp) / r.msp) * 100),
              },
              {
                key: "price_p10",
                label: "80% range",
                num: true,
                format: (_v, r) => `${inr(r.price_p10)}–${inr(r.price_p90)}`,
              },
              { key: "prob_below_msp", label: "Chance below MSP", num: true, format: (v) => pct(Number(v) * 100, 0) },
              { key: "confidence", label: "Confidence" },
            ]}
          />
        </div>
      </Section>

      <Section
        title="How accurate is this?"
        lede={
          <>
            Each method was tested on the last 12 weeks of data: forecast 1–4 weeks ahead from each week, then compared
            with what actually happened. The selected method&apos;s average error is {pct(selected?.mape_pct)}, versus{" "}
            {pct(naive?.mape_pct)} for simply repeating last week&apos;s price
            {selected?.improvement_vs_naive_pct != null && ` (${pct(selected.improvement_vs_naive_pct, 0)} better)`}.
            The chance-below-MSP figure was off by {pct((selected?.below_msp_calibration_err ?? 0) * 100, 0)} points on
            average.
          </>
        }
      >
        <div className="grid-1-1">
          <div className="card">
            <div className="fig-title">All crops</div>
            <DataTable
              rows={overall}
              columns={[
                {
                  key: "method",
                  label: "Method",
                  format: (v, r) => `${METHOD_LABEL[String(v)] ?? v}${r.is_selected ? " ✓" : ""}`,
                },
                { key: "mape_pct", label: "Avg error", num: true, format: (v) => pct(Number(v), 2) },
                { key: "mae_inr", label: "Avg error (₹)", num: true, format: (v) => inr(Number(v)) },
                { key: "n_forecasts", label: "Tests", num: true },
              ]}
            />
          </div>
          <div className="card">
            <div className="fig-title">{crop}</div>
            <DataTable
              rows={cropBt}
              columns={[
                {
                  key: "method",
                  label: "Method",
                  format: (v, r) => `${METHOD_LABEL[String(v)] ?? v}${r.is_selected ? " ✓" : ""}`,
                },
                { key: "mape_pct", label: "Avg error", num: true, format: (v) => pct(Number(v), 2) },
                { key: "mae_inr", label: "Avg error (₹)", num: true, format: (v) => dec2(Number(v)) },
                {
                  key: "below_msp_calibration_err",
                  label: "MSP-risk error",
                  num: true,
                  format: (v) => `${pct(Number(v) * 100, 0)} pts`,
                },
              ]}
            />
          </div>
        </div>
      </Section>
    </>
  );
}

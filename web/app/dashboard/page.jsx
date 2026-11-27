// Dashboard (/dashboard): KPIs and four sections (supply, price discovery, logistics, weather),
// all scoped by the filters in the URL (?from=&to=&crop=&district=&mandi=).
// URL values are sanitised against the real data before any query runs.
import { Suspense } from "react";
import { connection } from "next/server";
import FilterShell from "@/components/FilterShell";
import { RainScatter, TimeSeries } from "@/components/charts";
import { BarList, DataTable, Kpi, Section, TableView } from "@/components/ui";
import { dashboardData, filterOptions, sanitize } from "@/lib/dashboard";
import { day, dec1, dec2, inr, int, monthTick, pct, signedPct } from "@/lib/format";

export default function Page(props) {
  return (
    <Suspense fallback={<p className="lede">Loading dashboard…</p>}>
      <Dashboard searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }) {
  const raw = await searchParams;
  await connection();
  const options = filterOptions();
  const f = sanitize(raw, options);
  const d = dashboardData(f);

  const delayRate = d.trips > 0 ? (d.delayed / d.trips) * 100 : 0;
  const crashShare = d.priceRecords > 0 ? (d.crashes / d.priceRecords) * 100 : 0;
  const mandiName = f.mandi ? options.mandis.find((m) => m.id === f.mandi)?.name : undefined;

  // Delay rate is trip-weighted; crash share is crashes ÷ all price records in the selection.
  // Weather table view: binned summary instead of thousands of points
  const bins = [0, 10, 25, 50, 100, Infinity];
  const rainBins = bins.slice(0, -1).map((lo, i) => {
    const hi = bins[i + 1];
    const pts = d.weatherPoints.filter((p) => p.rain >= lo && p.rain < hi);
    return {
      range: hi === Infinity ? `${lo}+ mm` : `${lo}–${hi} mm`,
      days: pts.length,
      avg: pts.length ? pts.reduce((s, p) => s + p.qtl, 0) / pts.length : NaN,
    };
  });

  return (
    <FilterShell options={options} filters={f}>
      <div className="kpis" style={{ marginTop: 20 }}>
        <Kpi label="Total arrivals" value={dec2(d.totalArrivals)} unit="qtl" note="Sum of arrival_quantity_qtl" />
        <Kpi
          label="Price crashes"
          value={int(d.crashes)}
          unit="instances"
          status={
            d.crashes > 0 ? { kind: "critical", text: `${pct(crashShare)} of price records below MSP` } : undefined
          }
          note="Where modal price < MSP"
        />
        <Kpi
          label="Transport delay rate"
          value={dec1(delayRate)}
          unit="%"
          note={`${int(d.delayed)} delayed of ${int(d.trips)} trips`}
        />
        <Kpi label="Routes monitored" value={int(d.routes)} unit="routes" note="Mandi → warehouse" />
      </div>

      <Section title="Supply intelligence">
        <div className="grid-2-1">
          <div className="card">
            <div className="fig-title">
              Fig. 01 — Daily arrival volume (qtl){f.crop ? ` · ${f.crop}` : ""}
              {mandiName ? ` · ${mandiName}` : f.district ? ` · ${f.district}` : ""}
            </div>
            <TimeSeries data={d.trend.map((r) => ({ date: r.date, value: r.qtl }))} name="arrivals" format="qtl" />
            <TableView
              rows={d.trend}
              columns={[
                { key: "date", label: "Date", format: (v) => day(String(v)) },
                { key: "qtl", label: "Arrivals (qtl)", num: true, format: (v) => dec2(Number(v)) },
              ]}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div className="card">
              <div className="fig-title">Fig. 02 — Arrivals by crop (qtl)</div>
              <BarList
                label="Arrivals by crop"
                rows={d.byCrop.map((r) => ({ name: r.name, value: r.qtl }))}
                format={(n) => int(n)}
              />
            </div>
            <div className="card">
              <div className="fig-title">Top mandis by arrival volume</div>
              <DataTable
                rows={d.topMandis.map((r, i) => ({ ...r, rank: i + 1 }))}
                columns={[
                  { key: "rank", label: "#", num: true },
                  { key: "name", label: "Mandi" },
                  { key: "qtl", label: "Qtl", num: true, format: (v) => int(Number(v)) },
                ]}
              />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Price discovery">
        <div className="grid-2-1">
          <div className="card">
            {f.crop && d.msp != null ? (
              <>
                <div className="fig-title">Fig. 03 — {f.crop}: daily average modal price vs MSP (₹/qtl)</div>
                <TimeSeries
                  data={d.priceSeries}
                  name="modal price"
                  format="inr"
                  reference={{ y: d.msp, label: `MSP ${inr(d.msp)}` }}
                />
              </>
            ) : (
              <>
                <div className="fig-title">Fig. 03 — Modal price vs MSP, daily average gap (all crops, %)</div>
                <TimeSeries data={d.priceSeries} name="vs MSP" format="signedPct" reference={{ y: 0, label: "MSP" }} />
                <p className="fig-note">
                  Crops have very different price levels, so all crops are compared as % above or below their own MSP.
                  Pick a crop to see rupee prices.
                </p>
              </>
            )}
            <TableView
              rows={d.priceSeries}
              columns={[
                { key: "date", label: "Date", format: (v) => day(String(v)) },
                {
                  key: "value",
                  label: f.crop ? "Avg modal price (₹)" : "Avg gap to MSP (%)",
                  num: true,
                  format: (v) => (f.crop ? inr(Number(v)) : signedPct(Number(v))),
                },
              ]}
            />
          </div>
          <div className="card">
            <h3
              style={{
                fontSize: "1.2rem",
                borderBottom: "2px solid var(--hairline)",
                paddingBottom: 6,
                marginBottom: 10,
              }}
            >
              Price crash watch
            </h3>
            <div className="status critical">
              <span className="dot" aria-hidden />
              {int(d.crashes)} sales below MSP
            </div>
            <p style={{ fontSize: "0.88rem", margin: "8px 0 12px" }}>
              {pct(crashShare)} of {int(d.priceRecords)} price records fell below the Minimum Support Price.
            </p>
            <div className="fig-title">Crashes by crop</div>
            <BarList
              label="Price crashes by crop"
              rows={d.crashByCrop.map((r) => ({
                name: r.name,
                value: r.crashes,
                detail: `${pct((r.crashes / r.records) * 100)} of records`,
              }))}
              format={(n) => int(n)}
            />
            <div className="fig-title" style={{ marginTop: 16 }}>
              Worst gaps
            </div>
            <DataTable
              rows={d.worstGaps}
              columns={[
                { key: "mandi", label: "Mandi · date", format: (v, r) => `${v} · ${monthTick(String(r.date))}` },
                { key: "crop", label: "Crop" },
                { key: "gapPct", label: "vs MSP", num: true, format: (v) => signedPct(Number(v)) },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Logistics"
        lede="Routes are mandi → warehouse. A trip counts as delayed when its transit time exceeds 1.5× that route's average. The route data has no date or crop, so only the district and mandi filters apply here."
      >
        <div className="card">
          <div className="fig-title">Routes under pressure (highest delay rate, routes with ≥ 12 valid trips)</div>
          {d.worstRoutes.length ? (
            <DataTable
              rows={d.worstRoutes}
              columns={[
                { key: "mandi", label: "Mandi" },
                { key: "warehouse", label: "Warehouse" },
                { key: "trips", label: "Valid trips", num: true },
                { key: "delayed", label: "Delayed", num: true },
                { key: "rate", label: "Delay rate", num: true, format: (v) => pct(Number(v) * 100) },
                { key: "avgHours", label: "Avg transit (h)", num: true, format: (v) => dec1(Number(v)) },
              ]}
            />
          ) : (
            <div className="empty">No routes with at least 12 trips for this selection.</div>
          )}
        </div>
      </Section>

      <Section
        title="Weather × supply"
        lede="Daily rainfall at a mandi's paired sensor compared with that day's arrivals. This shows an observed relationship, not cause and effect. The crop filter doesn't apply, because weather is matched to all crops at a mandi."
      >
        <div className="grid-2-1">
          <div className="card">
            <div className="fig-title">Fig. 04 — Rainfall × daily arrivals (one dot per mandi-day)</div>
            <RainScatter points={d.weatherPoints} />
            <TableView
              summary="View as table (binned by rainfall)"
              rows={rainBins}
              columns={[
                { key: "range", label: "Rainfall" },
                { key: "days", label: "Mandi-days", num: true },
                { key: "avg", label: "Avg arrivals (qtl)", num: true, format: (v) => dec1(Number(v)) },
              ]}
            />
          </div>
          <div className="card">
            <div className="fig-title">Weather coverage</div>
            <Kpi label="Weather-matched mandi-days" value={int(d.weatherMatched)} />
            <div style={{ height: 12 }} />
            <Kpi
              label="Unmatched mandi-days kept"
              value={int(d.weatherTotal - d.weatherMatched)}
              note="No sensor reading for that mandi and day"
            />
          </div>
        </div>
      </Section>
    </FilterShell>
  );
}

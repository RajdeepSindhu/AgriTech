// Crop suggestions (/suggest?district=Sirsa): district picker / location, district context KPIs,
// and every crop ranked as an expandable row with the reasons behind its score.
// Unknown or missing ?district= falls back to the first district.
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";

import LocationPicker from "@/components/LocationPicker";
import { Kpi, MissingPredictions, Section, TableView } from "@/components/ui";
import { districts, hasPredictions, scoresFor } from "@/lib/predictions";
import { inr, int, pct, signedPct } from "@/lib/format";

export const metadata = { title: "Crop suggestions · Krishi Intelligence" };

// If #1 and #2 are within this many points, the page calls it a close call: the gap is smaller
// than the forecast's own uncertainty.
const CLOSE_CALL = 3; // score points

export default function Page(props) {
  return (
    <Suspense fallback={<p className="lede">Loading suggestions…</p>}>
      <Suggest searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Suggest({ searchParams }) {
  const raw = await searchParams;
  await connection();
  if (!hasPredictions()) return <MissingPredictions />;

  const places = districts();
  const district =
    typeof raw.district === "string" && places.some((p) => p.district === raw.district)
      ? raw.district
      : places[0].district;
  const place = places.find((p) => p.district === district);
  const rows = scoresFor(district);
  const gap = rows.length > 1 ? rows[0].score - rows[1].score : Infinity;

  return (
    <>
      <Section
        title="Crop suggestions"
        lede="Crops ranked by their market outlook in your district: expected price above MSP, the risk of selling below MSP, how much prices swing, how active the local market is for that crop, and whether local supply is surging."
      >
        <LocationPicker
          places={places.map(({ district, state, lat, lon }) => ({ district, state, lat, lon }))}
          value={district}
        />

        <div className="callout warn">
          <b>Market outlook only.</b> This ranking uses mandi prices and arrivals. It knows nothing about your soil,
          water, season, input costs or yields, so check with your local agriculture office before deciding what to
          plant.
        </div>

        <div className="kpis" style={{ marginTop: 16 }}>
          <Kpi label="District" value={place.district} note={place.state} />
          <Kpi label="Mandis in data" value={int(place.mandi_count)} />
          <Kpi
            label="Transport delay rate"
            value={place.delay_rate != null ? pct(place.delay_rate * 100) : "—"}
            note={
              place.total_trips ? `${int(place.total_trips)} trips from this district's mandis` : "No trips recorded"
            }
          />
          <Kpi
            label="Top suggestion"
            value={rows[0]?.crop_name ?? "—"}
            note={gap < CLOSE_CALL ? `Close call with ${rows[1]?.crop_name}` : "Clear lead"}
          />
        </div>

        {gap < CLOSE_CALL && (
          <p className="callout">
            <b>Close call.</b> The top two crops are within {CLOSE_CALL} points of each other, a gap smaller than the
            uncertainty in the forecasts. Treat them as equally good options.
          </p>
        )}

        <ol className="crop-rows">
          {rows.map((r) => (
            <li key={r.crop_name}>
              <details className="crop-row" open={r.rank === 1}>
                <summary>
                  <span className="rank" aria-label={`Rank ${r.rank}`}>
                    {r.rank}
                  </span>
                  <span className="crop-head">
                    <span className="crop-name">{r.crop_name}</span>
                    <span className={`badge ${r.confidence === "low" ? "low" : ""}`}>
                      {r.confidence} confidence · {int(r.n_price_obs)} local prices
                    </span>
                  </span>
                  <span className="crop-score">
                    <span className="score-track" aria-hidden>
                      <span className="score-fill" style={{ display: "block", width: `${r.score}%` }} />
                    </span>
                    <span>
                      <b>{r.score.toFixed(1)}</b>
                      <span className="of"> / 100</span>
                    </span>
                  </span>
                  <span className="crop-price">
                    {inr(r.forecast_price)}
                    <small>/qtl</small>
                  </span>
                  <span className="plus" aria-hidden="true" />
                </summary>
                <div className="crop-body">
                  <div className="facts">
                    <span>
                      Expected <b>{inr(r.forecast_price)}</b>/qtl
                    </span>
                    <span>
                      <b>{signedPct(r.margin_pct)}</b> vs MSP {inr(r.msp)}
                    </span>
                    <span>
                      <b>{pct(r.prob_below_msp * 100, 0)}</b> chance a sale is below MSP
                    </span>
                  </div>
                  <ul className="reasons">
                    <li>
                      Price swings ±{r.volatility_pct.toFixed(1)}%; 80% of sales between {inr(r.price_p10)} and{" "}
                      {inr(r.price_p90)}
                    </li>
                    <li>
                      {r.local_share_pct.toFixed(1)}% of arrivals at {district} mandis are {r.crop_name}
                    </li>
                    <li>
                      Local supply over the last 8 weeks is{" "}
                      {r.supply_change_pct > 10 ? "rising" : r.supply_change_pct < -10 ? "falling" : "steady"} (
                      {signedPct(r.supply_change_pct, 0)}),
                      {r.supply_change_pct > 10
                        ? " meaning more competition when selling"
                        : r.supply_change_pct < -10
                          ? " meaning less competition when selling"
                          : " so no change in competition"}
                    </li>
                  </ul>
                  <Link className="feature-go" href={`/forecast?crop=${encodeURIComponent(r.crop_name)}`}>
                    {r.crop_name} price forecast →
                  </Link>
                </div>
              </details>
            </li>
          ))}
        </ol>

        <TableView
          rows={rows}
          summary="View scores as table"
          columns={[
            { key: "rank", label: "#", num: true },
            { key: "crop_name", label: "Crop" },
            { key: "score", label: "Score", num: true, format: (v) => Number(v).toFixed(1) },
            { key: "margin_pct", label: "vs MSP", num: true, format: (v) => signedPct(Number(v)) },
            { key: "prob_below_msp", label: "Below MSP", num: true, format: (v) => pct(Number(v) * 100, 0) },
            { key: "volatility_pct", label: "Swing", num: true, format: (v) => pct(Number(v)) },
            { key: "local_share_pct", label: "Local share", num: true, format: (v) => pct(Number(v)) },
            { key: "supply_change_pct", label: "Supply trend", num: true, format: (v) => signedPct(Number(v), 0) },
            { key: "confidence", label: "Confidence" },
          ]}
        />
      </Section>

      <Section title="How the score works">
        <div className="card" style={{ fontSize: "0.9rem" }}>
          <p style={{ marginTop: 0 }}>
            Each crop gets 0–100 from five factors on fixed scales, so small differences stay small:
          </p>
          <ul>
            <li>
              <b>35% · Price vs MSP</b>: expected price, from −10% to +10% vs MSP
            </li>
            <li>
              <b>25% · Safety</b>: chance a sale lands above MSP. The district&apos;s own rate is blended with the
              crop-wide rate, because one district has few records
            </li>
            <li>
              <b>15% · Stability</b>: how much prices swing (0–20%)
            </li>
            <li>
              <b>15% · Market depth</b>: the crop&apos;s share of local arrivals (0–25%)
            </li>
            <li>
              <b>10% · Supply pressure</b>: last 8 weeks of local arrivals vs earlier (a surge lowers the score)
            </li>
          </ul>
          <p style={{ marginBottom: 0 }}>
            In this dataset prices don&apos;t differ measurably between districts, so most of the ranking comes from
            crop-level price and risk. District-level supply and market share then reorder crops that are otherwise
            close.
          </p>
        </div>
      </Section>
    </>
  );
}

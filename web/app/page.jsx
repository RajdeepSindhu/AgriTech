// Home page (/): district map + intro with expandable tool rows, headline stats, market picks,
// "How it works" and data caveats.
// Pattern used by every data page: the default export renders a static shell, and the part that
// reads the database sits in an async component under <Suspense> and calls connection(), so it
// runs per request (fresh data after each pipeline run) while the shell is prerendered.
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import DistrictMap from "@/components/DistrictMap";
import { AskIcon, DashboardIcon, ForecastIcon, SproutIcon } from "@/components/icons";
import Picks from "@/components/Picks";
import { homeStats, mapDistricts, marketPicks, previews } from "@/lib/home";
import { SUGGESTED } from "@/lib/suggested";
import { compact, day, inr, pct, signedPct } from "@/lib/format";

export default function Home() {
  return (
    <>
      <Suspense fallback={<p className="lede">Loading…</p>}>
        <Live />
      </Suspense>

      <section>
        <h2 className="section-header">How it works</h2>
        <ol className="steps">
          <li>
            <b>Clean</b>
            <span>
              Raw mandi, price, transport and sensor files are standardised: units, IDs, crop names, timestamps.
            </span>
          </li>
          <li>
            <b>Model</b>
            <span>A SQLite analytics layer joins them into arrivals, price-vs-MSP, route-delay and weather views.</span>
          </li>
          <li>
            <b>Forecast &amp; score</b>
            <span>Prices are forecast per crop and backtested; crops are ranked for each district.</span>
          </li>
          <li>
            <b>Explore</b>
            <span>This app reads the same database live, so a new pipeline run shows up on reload.</span>
          </li>
        </ol>
      </section>

      <section>
        <h2 className="section-header">Read this first</h2>
        <div className="callout warn" style={{ marginTop: 0 }}>
          Prices in this data don&apos;t differ measurably between districts and have no seasonal pattern over Jan–Sep
          2026, so forecasts are per crop and crop rankings are often close calls. Suggestions reflect market conditions
          only: they know nothing about your soil, water, season, input costs or yields.
        </div>
      </section>
    </>
  );
}

// Tiny server-rendered SVG line for the Dashboard tool row (decorative; numbers are given beside it).
// preserveAspectRatio="none" stretches it to the row width; non-scaling-stroke keeps the line 2px.
function Sparkline({ values }) {
  if (values.length < 2) return null;
  const w = 280,
    h = 56,
    min = Math.min(...values),
    max = Math.max(...values);
  const y = (v) => h - 4 - ((v - min) / (max - min || 1)) * (h - 8);
  const d = values
    .map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`)
    .join("");
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height={h}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ maxWidth: w, display: "block" }}
    >
      <path d={`${d}L${w},${h}L0,${h}Z`} fill="var(--series-1-wash)" />
      <path
        d={d}
        fill="none"
        stroke="var(--series-1)"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Everything on the home page that reads the database.
async function Live() {
  await connection();
  const s = homeStats();
  const points = mapDistricts();
  const pv = previews();
  const picks = marketPicks(s.end);
  // Full weeks only for the sparkline
  const weeks = pv.weekly.filter(
    (w) =>
      w.week <= s.end &&
      new Date(`${w.week}T00:00:00Z`).getTime() + 6 * 864e5 <= new Date(`${s.end}T00:00:00Z`).getTime(),
  );

  return (
    <>
      <div className="home-grid">
        {points.length > 0 ? (
          <DistrictMap points={points} />
        ) : (
          <div className="map-box">
            <p className="callout warn" style={{ margin: 16 }}>
              District data is missing from the database.
            </p>
          </div>
        )}

        <div className="intro-box">
          <p className="intro">
            Know the market <b>before</b> you take your crop to it. Arrivals, prices against MSP, transport delays and
            weather across {s.mandis} mandis in {s.districts} districts, with a price outlook and a crop ranking for
            your district.
          </p>

          <details className="tool-row">
            <summary>
              <span className="tool-icon">
                <DashboardIcon />
              </span>
              <span className="tool-title">
                Dashboard<small>Supply, prices, logistics and weather in one view</small>
              </span>
              <span className="plus" aria-hidden="true" />
            </summary>
            <div className="tool-body">
              <Sparkline values={weeks.map((w) => w.qtl)} />
              <p className="fig-note" style={{ marginTop: 4 }}>
                Weekly arrivals, {day(s.start)} – {day(s.end)}
              </p>
              <div className="facts">
                <span>
                  <b>{compact(s.arrivals)} qtl</b> arrived
                </span>
                <span>
                  <b>{pct(s.crashShare)}</b> of sales below MSP
                </span>
                <span>
                  <b>{pct(s.delayRate)}</b> of trips delayed
                </span>
              </div>
              <Link className="feature-go" href="/dashboard">
                Open dashboard →
              </Link>
            </div>
          </details>

          <details className="tool-row">
            <summary>
              <span className="tool-icon">
                <ForecastIcon />
              </span>
              <span className="tool-title">
                Price forecast<small>Expected prices for the next 4 weeks, with MSP risk</small>
              </span>
              <span className="plus" aria-hidden="true" />
            </summary>
            <div className="tool-body">
              {pv.forecasts.length ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Crop</th>
                        <th className="num">Next week</th>
                        <th className="num">vs MSP</th>
                        <th className="num">Below MSP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pv.forecasts.map((f) => (
                        <tr key={f.crop}>
                          <td>
                            <Link href={`/forecast?crop=${encodeURIComponent(f.crop)}`}>{f.crop}</Link>
                          </td>
                          <td className="num">{inr(f.price)}</td>
                          <td className="num">{signedPct(((f.price - f.msp) / f.msp) * 100)}</td>
                          <td className="num">{pct(f.risk * 100, 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="fig-note">Forecast data is missing from the database.</p>
              )}
              <Link className="feature-go" href="/forecast">
                See forecasts →
              </Link>
            </div>
          </details>

          <details className="tool-row">
            <summary>
              <span className="tool-icon">
                <SproutIcon />
              </span>
              <span className="tool-title">
                Crop suggestions<small>Which crop has the best market outlook in your district</small>
              </span>
              <span className="plus" aria-hidden="true" />
            </summary>
            <div className="tool-body">
              {pv.topCrops.length > 0 && (
                <ul className="mini-list">
                  {pv.topCrops.map((t) => (
                    <li key={t.crop}>
                      <b>{t.crop}</b> ranks first in {t.districts} of {s.districts} districts
                    </li>
                  ))}
                </ul>
              )}
              <p className="fig-note">Scores are close in most districts; open your district to see the reasons.</p>
              <Link className="feature-go" href="/suggest">
                Find my district →
              </Link>
            </div>
          </details>

          <details className="tool-row">
            <summary>
              <span className="tool-icon">
                <AskIcon />
              </span>
              <span className="tool-title">
                Ask the data<small>Plain-English questions, with the chart, table and SQL</small>
              </span>
              <span className="plus" aria-hidden="true" />
            </summary>
            <div className="tool-body">
              <div className="chips" style={{ margin: 0 }}>
                {SUGGESTED.slice(0, 5).map((q) => (
                  <Link key={q} className="chip" href={`/ask?q=${encodeURIComponent(q)}`}>
                    {q}
                  </Link>
                ))}
              </div>
              <Link className="feature-go" href="/ask">
                Ask a question →
              </Link>
            </div>
          </details>
        </div>
      </div>

      <dl className="stat-strip">
        <div>
          <dt>Data period</dt>
          <dd>
            {day(s.start)} – {day(s.end)}
          </dd>
        </div>
        <div>
          <dt>Coverage</dt>
          <dd>
            {s.mandis} mandis · {s.districts} districts · {s.crops} crops
          </dd>
        </div>
        <div>
          <dt>Arrivals</dt>
          <dd>{compact(s.arrivals)} qtl</dd>
        </div>
        <div>
          <dt>Sales below MSP</dt>
          <dd>{pct(s.crashShare)}</dd>
        </div>
        <div>
          <dt>Trips delayed</dt>
          <dd>{pct(s.delayRate)}</dd>
        </div>
      </dl>

      <div className="picks-grid">
        <Picks title="Price watch" items={picks.price} />
        <Picks title="Supply & logistics" items={picks.supply} />
      </div>
    </>
  );
}

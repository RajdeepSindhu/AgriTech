"use client";

// Home-page district map: hand-drawn SVG (no map library, no tiles, no external requests).
// One dot per district at its headquarters, sized by total arrivals, on a dotted halftone background.
// Hover/focus shows a tooltip; clicking opens that district's crop suggestions and remembers it;
// "Use my location" rings the nearest district. A table view repeats the same data.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { readDistrict, saveDistrict, subscribeDistrict } from "@/lib/district-store";
import { compact, day } from "@/lib/format";
import { useLocate } from "@/lib/useLocate";
import LocateMessage from "./LocateMessage";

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
 * }} MapPoint
 */

// Simple equirectangular projection, longitudes scaled by cos(latitude) so distances look right.
const W = 520,
  H = 520,
  PAD = 40;
const LON0 = 73.5,
  LON1 = 80.3,
  LAT0 = 26.7,
  LAT1 = 32.1;
const COS = Math.cos((29.4 * Math.PI) / 180);
const K = Math.min((W - 2 * PAD) / ((LON1 - LON0) * COS), (H - 2 * PAD) / (LAT1 - LAT0));
const px = (lon) => PAD + (lon - LON0) * COS * K;
const py = (lat) => PAD + (LAT1 - lat) * K;

// Labels go right of the dot unless a neighbour sits there.
const LABEL_LEFT = new Set(["Patiala", "Moga", "Ferozepur", "Bathinda", "Sirsa", "Bareilly", "Kurukshetra", "Karnal"]);
const STATE_LABELS = [
  { name: "Punjab", lat: 31.85, lon: 75.9 },
  { name: "Haryana", lat: 28.75, lon: 75.0 },
  { name: "Uttar Pradesh", lat: 27.65, lon: 78.6 },
];

export default function DistrictMap({ points }) {
  const router = useRouter();
  const saved = useSyncExternalStore(subscribeDistrict, readDistrict, () => null);
  const [hover, setHover] = useState(null);
  const { status, locate } = useLocate(
    points.map(({ district, state, lat, lon }) => ({ district, state, lat, lon })),
    (d) => saveDistrict(d),
  );

  // Dot area (not radius) grows with arrivals, hence the square root; 5-16px radius range
  const max = Math.max(...points.map((p) => p.arrivals), 1);
  const radius = (a) => 5 + 11 * Math.sqrt(a / max);
  const hovered = points.find((p) => p.district === hover);
  const savedPoint = points.find((p) => p.district === saved);

  // Dots are real links (they work without JavaScript); with JS we also remember the district
  // and navigate client-side.
  function open(e, district) {
    e.preventDefault();
    saveDistrict(district);
    router.push(`/suggest?district=${encodeURIComponent(district)}`);
  }

  return (
    <div className="map-box">
      <div className="box-label">
        <span>Districts in the data</span>
        <button type="button" className="icon-btn" onClick={locate} disabled={status.kind === "locating"}>
          {status.kind === "locating" ? "Finding you…" : "◎ Use my location"}
        </button>
      </div>

      <div className="map-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="map-title" className="district-map">
          {/* One string, not text + {value} + text: React renders <title> as a single text node on
              the server, so mixed children would not match the browser render (hydration error). */}
          <title id="map-title">
            {`Map of ${points.length} districts. Dot size shows total crop arrivals. Select a district to see its crop suggestions.`}
          </title>
          <defs>
            <pattern id="halftone" width="9" height="9" patternUnits="userSpaceOnUse">
              <circle cx="4.5" cy="4.5" r="1.1" fill="var(--hairline)" />
            </pattern>
          </defs>
          <rect x="0" y="0" width={W} height={H} fill="url(#halftone)" aria-hidden="true" />

          {STATE_LABELS.map((s) => (
            <text key={s.name} x={px(s.lon)} y={py(s.lat)} className="map-state" aria-hidden="true">
              {s.name}
            </text>
          ))}

          {points.map((p) => {
            const x = px(p.lon),
              y = py(p.lat),
              r = radius(p.arrivals);
            const isSaved = p.district === saved;
            const href = `/suggest?district=${encodeURIComponent(p.district)}`;
            return (
              <a
                key={p.district}
                href={href}
                onClick={(e) => open(e, p.district)}
                onMouseEnter={() => setHover(p.district)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(p.district)}
                onBlur={() => setHover(null)}
                aria-label={`${p.district}, ${p.state}: ${compact(p.arrivals)} quintals${p.topCrop ? `, top crop ${p.topCrop}` : ""}${isSaved ? ", your district" : ""}`}
                className="map-dot"
              >
                {/* Invisible, larger hit area so small dots are easy to hover and tap */}
                <circle cx={x} cy={y} r={Math.max(r + 6, 14)} fill="transparent" />
                {isSaved && <circle cx={x} cy={y} r={r + 5} fill="none" stroke="var(--ink)" strokeWidth={2} />}
                <circle
                  cx={x}
                  cy={y}
                  r={r}
                  fill="var(--series-1)"
                  stroke="var(--card)"
                  strokeWidth={2}
                  className="dot"
                />
              </a>
            );
          })}

          {/* Labels in their own layer, above every dot */}
          <g aria-hidden="true">
            {points.map((p) => {
              const x = px(p.lon),
                y = py(p.lat),
                r = radius(p.arrivals);
              const left = LABEL_LEFT.has(p.district);
              return (
                <text
                  key={p.district}
                  x={left ? x - r - 5 : x + r + 5}
                  y={y + 4}
                  textAnchor={left ? "end" : "start"}
                  className={p.district === saved || hover === p.district ? "map-label strong" : "map-label"}
                >
                  {p.district}
                </text>
              );
            })}
          </g>
        </svg>

        {hovered && (
          <div
            className="tip map-tip"
            style={{
              left: `${(px(hovered.lon) / W) * 100}%`,
              top: `${(py(hovered.lat) / H) * 100}%`,
            }}
            role="status"
          >
            <div className="t">
              {hovered.district}, {hovered.state}
            </div>
            <div className="row">
              <span className="v">{compact(hovered.arrivals)} qtl</span>
              <span className="n">arrivals · {hovered.mandis} mandis</span>
            </div>
            {hovered.topCrop && (
              <div className="row">
                <span className="v">{hovered.topCrop}</span>
                <span className="n">best market outlook</span>
              </div>
            )}
            {hovered.tempC != null && hovered.weatherDate && (
              <div className="row">
                <span className="v">
                  {hovered.tempC.toFixed(0)}°C · {hovered.rainMm?.toFixed(0)} mm
                </span>
                <span className="n">{day(hovered.weatherDate)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="fig-note" style={{ margin: "0 16px 12px" }}>
        Dot size = total arrivals, Jan–Sep 2026. Positions are district headquarters; there are no boundaries in the
        data.
        {savedPoint ? " The ringed dot is your district." : ""}
      </p>

      <div style={{ margin: "0 16px" }}>
        <LocateMessage
          status={status}
          action={
            status.kind === "found" ? (
              <Link href={`/suggest?district=${encodeURIComponent(status.district)}`}>
                See crop suggestions for {status.district} →
              </Link>
            ) : undefined
          }
        />
      </div>

      <details className="table-view" style={{ margin: "0 16px 14px" }}>
        <summary>View as table</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>District</th>
                <th>State</th>
                <th className="num">Arrivals (qtl)</th>
                <th>Best outlook</th>
              </tr>
            </thead>
            <tbody>
              {[...points]
                .sort((a, b) => b.arrivals - a.arrivals)
                .map((p) => (
                  <tr key={p.district}>
                    <td>
                      <Link href={`/suggest?district=${encodeURIComponent(p.district)}`}>{p.district}</Link>
                    </td>
                    <td>{p.state}</td>
                    <td className="num">{Math.round(p.arrivals).toLocaleString("en-IN")}</td>
                    <td>{p.topCrop ?? "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

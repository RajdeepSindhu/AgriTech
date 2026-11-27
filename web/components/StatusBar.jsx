"use client";

// Masthead status line: saved district, last data date, and that district's last sensor reading.
// The district comes from localStorage via useSyncExternalStore: the server renders the
// "Set your district" state, then the browser swaps in the saved district after hydration,
// and the bar updates instantly when the district changes anywhere on the site.

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { readDistrict, subscribeDistrict } from "@/lib/district-store";
import { day } from "@/lib/format";

/**
 * @typedef {{
 *   district: string;
 *   state: string;
 *   weatherDate: string | null;
 *   tempC: number | null;
 *   rainMm: number | null;
 * }} StatusDistrict
 */

const STATE_CODE = { Haryana: "HR", Punjab: "PB", "Uttar Pradesh": "UP" };

function Pin() {
  return (
    <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true" style={{ flex: "none" }}>
      <path
        d="M5 11.5S1 7.2 1 4.6A4 4 0 0 1 9 4.6C9 7.2 5 11.5 5 11.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <circle cx="5" cy="4.6" r="1.3" fill="currentColor" />
    </svg>
  );
}

/** "📍 SIRSA, HR · DATA TO 9 SEP 2026 · 29.6°C · 32 MM" — district remembered in this browser. */
export default function StatusBar({ districts, dataEnd }) {
  const saved = useSyncExternalStore(subscribeDistrict, readDistrict, () => null);
  const d = districts.find((x) => x.district === saved);

  return (
    <span className="status-bar">
      {d ? (
        <Link
          href={`/suggest?district=${encodeURIComponent(d.district)}`}
          title="Your district (change it on Crop suggestions)"
        >
          <Pin /> {d.district}, {STATE_CODE[d.state] ?? d.state}
        </Link>
      ) : (
        <Link href="/suggest" title="Pick a district or use your location">
          <Pin /> Set your district
        </Link>
      )}
      <span title="Last date in the dataset">Data to {day(dataEnd)}</span>
      {d &&
        (d.tempC != null && d.weatherDate ? (
          <span title={`Average of this district's sensors on ${day(d.weatherDate)}`}>
            {d.tempC.toFixed(0)}°C · {d.rainMm?.toFixed(0)} mm
          </span>
        ) : (
          <span title="No sensor in this district reported on the last day">No sensor data</span>
        ))}
    </span>
  );
}

"use client";

// District selector for the Crop suggestions page (dropdown grouped by state + "Use my location").

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { saveDistrict } from "@/lib/district-store";
import { FAR_KM } from "@/lib/geo";
import { useLocate } from "@/lib/useLocate";
import LocateMessage from "./LocateMessage";

/**
 * District dropdown + "Use my location".
 * The position is read in the browser, matched to the nearest district centre here,
 * and never sent anywhere — only the district name goes into the URL (and is remembered in this browser).
 */
export default function LocationPicker({ places, value }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const go = (district) => {
    saveDistrict(district);
    const qs = new URLSearchParams({ district });
    startTransition(() => router.replace(`/suggest?${qs}`, { scroll: false }));
  };
  const { status, setStatus, locate } = useLocate(places, go);

  const byState = places.reduce((acc, p) => {
    (acc[p.state] ??= []).push(p);
    return acc;
  }, {});

  return (
    <div>
      <div className="filters">
        <div className="field">
          <label htmlFor="district">District</label>
          <select
            id="district"
            value={value}
            disabled={pending}
            onChange={(e) => {
              setStatus({ kind: "idle" });
              go(e.target.value);
            }}
          >
            {Object.entries(byState).map(([state, ps]) => (
              <optgroup key={state} label={state}>
                {ps.map((p) => (
                  <option key={p.district} value={p.district}>
                    {p.district}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <button type="button" className="btn primary" onClick={locate} disabled={status.kind === "locating" || pending}>
          {status.kind === "locating" ? "Finding you…" : "Use my location"}
        </button>
      </div>
      <LocateMessage status={status} />
      <p className="sr-only">Districts further than {FAR_KM} km away are flagged.</p>
    </div>
  );
}

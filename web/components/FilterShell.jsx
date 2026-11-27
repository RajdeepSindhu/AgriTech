"use client";

// The dashboard's filter row (period presets, dates, crop, district, mandi) wrapped around the
// server-rendered dashboard. Filters live in the URL: changing one replaces the query string,
// Next.js re-renders the page on the server, and the old content stays visible (dimmed) until
// the new data arrives.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

/**
 * @typedef {{
 *   minDate: string;
 *   maxDate: string;
 *   crops: string[];
 *   districts: string[];
 *   mandis: { id: string; name: string; district: string | null }[];
 * }} Options
 */
/** @typedef {{ from?: string; to?: string; crop?: string; district?: string; mandi?: string }} Filters */

// iso date minus `days`, in UTC (used for the "last 30/90 days" presets, counted from the data's end)
function shift(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export default function FilterShell({ options, filters, children }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Latest requested filters: a second change made before the first one finishes loading
  // must build on the first, not on the (stale) props.
  const latest = useRef(filters);
  useEffect(() => {
    latest.current = filters;
  }, [filters]);

  function apply(next) {
    latest.current = next;
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
    const s = qs.toString();
    startTransition(() => router.replace(s ? `/dashboard?${s}` : "/dashboard", { scroll: false }));
  }
  const set = (patch) => apply({ ...latest.current, ...patch });

  const presets = [
    { label: "All", from: undefined, to: undefined },
    { label: "Last 30 days", from: shift(options.maxDate, 29), to: options.maxDate },
    { label: "Last 90 days", from: shift(options.maxDate, 89), to: options.maxDate },
  ];
  const activePreset = presets.find((p) => p.from === filters.from && p.to === filters.to)?.label;
  const mandis = filters.district ? options.mandis.filter((m) => m.district === filters.district) : options.mandis;
  const anyActive = Object.values(filters).some(Boolean);

  return (
    <>
      <div className="filters" role="search" aria-label="Dashboard filters">
        <div className="field">
          <label>Period (data ends {options.maxDate})</label>
          <div className="presets">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn"
                aria-pressed={activePreset === p.label}
                onClick={() => set({ from: p.from, to: p.to })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="f-from">From</label>
          <input
            id="f-from"
            type="date"
            min={options.minDate}
            max={options.maxDate}
            value={filters.from ?? ""}
            onChange={(e) => set({ from: e.target.value || undefined })}
          />
        </div>
        <div className="field">
          <label htmlFor="f-to">To</label>
          <input
            id="f-to"
            type="date"
            min={options.minDate}
            max={options.maxDate}
            value={filters.to ?? ""}
            onChange={(e) => set({ to: e.target.value || undefined })}
          />
        </div>
        <div className="field">
          <label htmlFor="f-crop">Crop</label>
          <select id="f-crop" value={filters.crop ?? ""} onChange={(e) => set({ crop: e.target.value || undefined })}>
            <option value="">All crops</option>
            {options.crops.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-district">District</label>
          <select
            id="f-district"
            value={filters.district ?? ""}
            onChange={(e) => set({ district: e.target.value || undefined, mandi: undefined })}
          >
            <option value="">All districts</option>
            {options.districts.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-mandi">Mandi</label>
          <select
            id="f-mandi"
            value={filters.mandi ?? ""}
            onChange={(e) => set({ mandi: e.target.value || undefined })}
          >
            <option value="">All mandis</option>
            {mandis.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        {anyActive && (
          <button type="button" className="btn" onClick={() => apply({})}>
            Reset
          </button>
        )}
      </div>
      <div className={pending ? "pending" : undefined} aria-busy={pending}>
        {children}
      </div>
    </>
  );
}

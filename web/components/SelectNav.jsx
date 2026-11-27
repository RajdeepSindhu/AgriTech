"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * A <select> that navigates by updating one query param (used for the crop picker on /forecast).
 * The select is disabled while the new page loads so users can't queue conflicting changes.
 */
export default function SelectNav({ id, label, param, value, options, path }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const qs = new URLSearchParams({ [param]: e.target.value });
          startTransition(() => router.replace(`${path}?${qs}`, { scroll: false }));
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";

import { ShuffleIcon } from "./icons";

const PAGE = 4;

/** A panel of 4 market picks; ↻ shows the next 4 from the pool (wrapping around). */
export default function Picks({ title, items }) {
  const [page, setPage] = useState(0);
  // `page` only ever increases; modulo wraps it around the pool. If the last page is short,
  // it borrows items from the start of the pool so the panel always shows 4.
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  const start = (page % pages) * PAGE;
  const shown = Array.from({ length: Math.min(PAGE, items.length) }, (_, i) => items[(start + i) % items.length]);

  return (
    <section className="picks" aria-label={title}>
      <div className="box-label">
        <span>{title}</span>
        {pages > 1 && (
          <button
            type="button"
            className="icon-btn shuffle"
            onClick={() => setPage((p) => p + 1)}
            aria-label={`Show more ${title.toLowerCase()} (${(page % pages) + 1} of ${pages})`}
            title="Show more"
          >
            <ShuffleIcon />
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="empty" style={{ margin: 16 }}>
          Nothing to show yet.
        </p>
      ) : (
        <ul className="pick-grid" aria-live="polite">
          {shown.map((p) => (
            <li key={`${p.kind}-${p.title}`}>
              <Link href={p.href} className="pick">
                <span className="pick-code" aria-hidden="true">
                  {p.code}
                </span>
                <span className="pick-text">
                  <span className="pick-title">{p.title}</span>
                  <span className="pick-sub">{p.subtitle}</span>
                  <span className="pick-kind">{p.kind}</span>
                </span>
                <span className="pick-go" aria-hidden="true">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

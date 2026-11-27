// Small shared building blocks used across pages: section header, KPI tile, horizontal bar list,
// data tables (with a collapsible "View as table" variant) and the missing-predictions notice.
// No "use client": these render on the server by default, and also work inside client components.

/** A page section with the newsprint rule-and-title header and an optional intro line. */
export function Section({ title, lede, children }) {
  return (
    <section>
      <h2 className="section-header">{title}</h2>
      {lede && <p className="lede">{lede}</p>}
      {children}
    </section>
  );
}

/**
 * A headline number tile. Long values get a smaller font (by character count) so they never wrap.
 * `status` adds a coloured dot + text (colour is never the only signal).
 */
export function Kpi({ label, value, unit, note, status }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div>
        <span className={`value${value.length > 13 ? " xlong" : value.length > 9 ? " long" : ""}`}>{value}</span>
        {unit && <span className="unit">{unit}</span>}
      </div>
      {status && (
        <div className={`status ${status.kind}`} style={{ marginTop: 6 }}>
          <span className="dot" aria-hidden />
          {status.text}
        </div>
      )}
      {note && <div className="note">{note}</div>}
    </div>
  );
}

/** Horizontal bars in plain HTML: ≤24px thick, 4px rounded data-end, value at the tip. */
export function BarList({ rows, format, label }) {
  if (!rows.length) return <div className="empty">No data for the selected filters.</div>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="bars" role="list" aria-label={label}>
      {rows.map((r) => (
        <div
          className="bar-row"
          role="listitem"
          key={r.name}
          tabIndex={0}
          title={`${r.name}: ${format(r.value)}${r.detail ? ` (${r.detail})` : ""}`}
        >
          <span className="name">{r.name}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `calc((100% - 90px) * ${r.value / max})` }} />
            <span className="bar-val">{format(r.value)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Shown by pages that need the prediction tables when they don't exist in the database. */
export function MissingPredictions() {
  return (
    <div className="callout warn" style={{ marginTop: 24 }}>
      Forecast tables are missing from the database. Check that <code>Dataset/agritech_analytics.db</code> is the
      complete prebuilt file, then reload.
    </div>
  );
}

/**
 * The table twin every chart carries: a collapsed <details> with the chart's data, so values are
 * readable without hovering (and by screen readers). Long tables are capped at `max` rows.
 */
export function TableView({ rows, columns, summary = "View as table", max = 400 }) {
  if (!rows.length) return null;
  return (
    <details className="table-view">
      <summary>
        {summary}
        {rows.length > max ? ` (first ${max} of ${rows.length})` : ""}
      </summary>
      <DataTable rows={rows.slice(0, max)} columns={columns} />
    </details>
  );
}

/**
 * Simple table. Each column picks a row key, a header label, optional right-aligned numeric
 * styling (`num`) and an optional formatter that also receives the whole row.
 */
export function DataTable({ rows, columns }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c, j) => (
              <th key={j} className={c.num ? "num" : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns.map((c, j) => (
                <td key={j} className={c.num ? "num" : undefined}>
                  {c.format ? c.format(r[c.key], r) : String(r[c.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

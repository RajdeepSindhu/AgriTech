"use client";

// The "Ask the data" chat-style UI. Sends questions to POST /api/agent and renders each answer
// (newest first) with its summary, an optional chart, the data table and the SQL that ran.
// `initial` lets the server pre-answer a shared /ask?q=... link.

import Link from "next/link";
import { useState } from "react";

import { FORMATTERS as FMT } from "@/lib/format";
import { RainScatter, TimeSeries } from "./charts";
import { BarList, DataTable } from "./ui";

/** Renders **bold** segments as <b>; everything else is plain text (React escapes it). */
function Rich({ text }) {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : <span key={i}>{part}</span>,
    );
}

/** @typedef {{ question: string; result?: import("@/lib/agent").AgentResult; error?: string }} Turn */

export default function AskAgent({ suggested, initial }) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState(() => (initial ? [initial] : []));

  // Ask one question; ignores empty input and double submits while a request is in flight.
  async function ask(question) {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setInput("");
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      setTurns((t) => [
        { question: q, ...(res.ok ? { result: data } : { error: data.error ?? "Request failed." }) },
        ...t,
      ]);
    } catch {
      setTurns((t) => [{ question: q, error: "Couldn't reach the server." }, ...t]);
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e) => {
    e.preventDefault();
    void ask(input);
  };

  return (
    <div>
      <form className="ask-form" onSubmit={onSubmit}>
        <label htmlFor="q" className="sr-only">
          Your question
        </label>
        <input
          id="q"
          type="text"
          value={input}
          maxLength={300}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. What should I grow in Karnal?"
          autoComplete="off"
        />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()}>
          {busy ? "Thinking…" : "Ask"}
        </button>
      </form>
      <div className="chips" aria-label="Example questions">
        {suggested.map((s) => (
          <button key={s} type="button" className="chip" onClick={() => void ask(s)} disabled={busy}>
            {s}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {turns.map((t, i) => (
          <article className="card answer" key={`${turns.length - i}`}>
            <div className="interp">You asked: {t.question}</div>
            {t.error && <p className="callout warn">{t.error}</p>}
            {t.result && <Answer r={t.result} />}
          </article>
        ))}
      </div>
    </div>
  );
}

// One answer card. The chart kind comes from the agent; the data table is open by default when
// there's no chart, so every answer always shows its numbers.
function Answer({ r }) {
  const chart = r.chart;
  const data = r.chartData ?? [];
  return (
    <>
      <h3 style={{ fontSize: "1.25rem", margin: "6px 0" }}>{r.title}</h3>
      <div className="interp">Interpreted as: {r.interpreted.join(" · ")}</div>
      <ul>
        {r.summary.map((s, i) => (
          <li key={i}>
            <Rich text={s} />
          </li>
        ))}
      </ul>
      {r.link && (
        <p style={{ margin: "4px 0 12px" }}>
          <Link href={r.link.href}>{r.link.label} →</Link>
        </p>
      )}

      {chart?.kind === "line" && (
        <TimeSeries data={data} name={chart.name} format={chart.format} reference={chart.reference} />
      )}
      {chart?.kind === "bars" && (
        <BarList
          label={r.title}
          rows={data.map((d) => ({ name: String(d.name), value: d.value }))}
          format={FMT[chart.format]}
        />
      )}
      {chart?.kind === "scatter" && (
        <>
          <div className="fig-title">
            {chart.xLabel} × {chart.yLabel}
          </div>
          <RainScatter points={data.map((d) => ({ rain: d.x, qtl: d.y, date: d.date, mandi: d.mandi }))} />
        </>
      )}

      {r.rows.length > 0 && (
        <details className="table-view" open={!chart}>
          <summary>
            View data ({r.rows.length} rows{r.rows.length >= 200 ? ", first 200" : ""})
          </summary>
          <DataTable
            rows={r.rows.slice(0, 200)}
            columns={r.columns.map((c) => ({
              key: c.key,
              label: c.label,
              num: !!c.format,
              format: c.format ? (v) => (v == null ? "—" : FMT[c.format](Number(v))) : undefined,
            }))}
          />
        </details>
      )}
      {r.sql && (
        <details className="table-view">
          <summary>View SQL</summary>
          <pre className="sql">
            {r.sql.replace(/\n\s+/g, "\n  ")}
            {r.params.length ? `\n\n-- params: ${JSON.stringify(r.params)}` : ""}
          </pre>
        </details>
      )}
    </>
  );
}

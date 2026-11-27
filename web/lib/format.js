// Number and date formatting shared by server and client code (no server-only imports here).
// "en-IN" gives Indian digit grouping (57,37,853). Every helper shows "—" for missing values
// instead of "NaN" or "null".

// Formatters are created once and reused: Intl.NumberFormat is relatively costly to construct.
const nf0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

// int: 1,234 · dec1: 1,234.5 · dec2: 1,234.50 · inr: ₹1,234 · pct: 12.3% · signedPct: +12.3% / -4.0%
export const int = (n) => (n == null || Number.isNaN(n) ? "—" : nf0.format(n));
export const dec1 = (n) => (n == null || Number.isNaN(n) ? "—" : nf1.format(n));
export const dec2 = (n) => (n == null || Number.isNaN(n) ? "—" : nf2.format(n));
export const inr = (n) => (n == null || Number.isNaN(n) ? "—" : `₹${nf0.format(n)}`);
export const pct = (n, digits = 1) => (n == null || Number.isNaN(n) ? "—" : `${n.toFixed(digits)}%`);
export const signedPct = (n, digits = 1) => {
  if (n == null || Number.isNaN(n)) return "—";
  const s = n.toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`; // no "-0%"
  return `${n > 0 ? "+" : ""}${s}%`;
};

/**
 * Named formats, so Server Components can tell Client Components how to format (functions can't cross).
 * @typedef {"qtl" | "inr" | "pct" | "signedPct" | "num" | "score"} FormatKey
 */
export const FORMATTERS = {
  qtl: (n) => `${nf0.format(n)} qtl`,
  inr: (n) => `₹${nf0.format(n)}`,
  pct: (n) => `${n.toFixed(1)}%`,
  signedPct: (n) => signedPct(n),
  num: (n) => (Number.isInteger(n) ? nf0.format(n) : n.toFixed(1)),
  score: (n) => n.toFixed(1),
};

/** Compact axis ticks: full under 10,000, then 10K / 1.2M. */
export function compact(n) {
  const a = Math.abs(n);
  if (a >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${+(n / 1e3).toFixed(0)}K`;
  return nf0.format(n);
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-07-04" -> "4 Jul 2026" (string-based, no timezone shifts). */
export function day(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${months[m - 1]} ${y}`;
}
/** "2026-07-04" -> "4 Jul" (short form for chart axes and compact lists). */
export function monthTick(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${months[m - 1]}`;
}

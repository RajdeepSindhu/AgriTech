// Feedback after "Use my location": the matched district and distance, a warning when the user is
// far outside the covered area, or an error (permission denied, timeout, unsupported).
// Rendered in an aria-live region so screen readers announce the result.

export default function LocateMessage({ status, action }) {
  return (
    <div aria-live="polite">
      {status.kind === "found" && !status.far && (
        <p className="callout">
          Nearest district in the data: <b>{status.district}</b> ({Math.round(status.km)} km from you). Your exact
          position stays in your browser. {action}
        </p>
      )}
      {status.kind === "found" && status.far && (
        <p className="callout warn">
          You&apos;re about {Math.round(status.km).toLocaleString("en-IN")} km from the nearest district in this data (
          {status.district}). The data only covers Haryana, Punjab and parts of Uttar Pradesh, so these suggestions may
          not reflect your local market. Showing {status.district}; pick another district if that fits better. {action}
        </p>
      )}
      {status.kind === "error" && <p className="callout warn">{status.message}</p>}
    </div>
  );
}

"use client";

// Auto / Light / Dark theme switch. How theming works end to end:
//   - globals.css defines colours as CSS variables, with dark values under
//     prefers-color-scheme (Auto) and under :root[data-theme="dark"] (forced)
//   - choosing Light/Dark sets data-theme on <html> and saves it in localStorage ("theme");
//     Auto removes both, so the OS setting decides
//   - an inline script in app/layout.tsx re-applies the saved choice before first paint

import { useLayoutEffect, useSyncExternalStore } from "react";

/** @typedef {"system" | "light" | "dark"} Mode */
const KEY = "theme";
const EVENT = "themechange";

// Saved mode, or "system" when nothing (or something invalid) is stored or storage is blocked
function read() {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function apply(mode) {
  const root = document.documentElement;
  if (mode === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", mode);
}

function subscribe(onChange) {
  window.addEventListener("storage", onChange); // other tabs
  window.addEventListener(EVENT, onChange); // this tab
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

/** System / Light / Dark. The choice is saved in localStorage; the inline script in layout.tsx applies it before paint. */
export default function ThemeSwitch() {
  const mode = useSyncExternalStore(subscribe, read, () => "system");

  // Re-apply after React's dev-only remount clears the attribute the inline script set (no-op in production).
  // Also keeps other open tabs in sync when the choice changes.
  // Reads storage rather than `mode`: during hydration `mode` is the server snapshot ("system").
  useLayoutEffect(() => {
    apply(read());
  }, [mode]);

  function choose(next) {
    try {
      if (next === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // storage blocked (private mode): still switch for this page view
    }
    apply(next);
    window.dispatchEvent(new Event(EVENT));
  }

  return (
    <div className="theme-switch" role="group" aria-label="Colour theme">
      {["system", "light", "dark"].map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => choose(m)}>
          {m === "system" ? "Auto" : m === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}

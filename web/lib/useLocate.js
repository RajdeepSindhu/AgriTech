"use client";

import { useState } from "react";
import { nearestDistrict } from "./geo";

/**
 * @typedef {{ kind: "idle" }
 * | { kind: "locating" }
 * | { kind: "found"; district: string; km: number; far: boolean }
 * | { kind: "error"; message: string }} LocateStatus
 */

/**
 * Browser geolocation -> nearest district. The position never leaves the browser.
 * `onFound` receives the district name only.
 */
export function useLocate(places, onFound) {
  const [status, setStatus] = useState({ kind: "idle" });

  function locate() {
    if (!("geolocation" in navigator)) {
      setStatus({ kind: "error", message: "This browser can't share location. Pick your district from the list." });
      return;
    }
    if (!window.isSecureContext) {
      setStatus({
        kind: "error",
        message: "Location needs a secure (https) connection. Pick your district from the list.",
      });
      return;
    }
    setStatus({ kind: "locating" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const n = nearestDistrict(pos.coords.latitude, pos.coords.longitude, places);
        if (!n) {
          setStatus({ kind: "error", message: "Couldn't read a valid position. Pick your district from the list." });
          return;
        }
        setStatus({ kind: "found", district: n.district, km: n.km, far: n.far });
        onFound(n.district);
      },
      (err) => {
        const message =
          err.code === err.PERMISSION_DENIED
            ? "Location permission was denied. Pick your district from the list, or allow location in your browser settings."
            : err.code === err.TIMEOUT
              ? "Finding your location took too long. Try again or pick your district from the list."
              : "Your location isn't available right now. Pick your district from the list.";
        setStatus({ kind: "error", message });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 },
    );
  }

  return { status, setStatus, locate };
}

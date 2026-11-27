// Pure location helpers — no browser APIs, safe to unit test and to use on server or client.

/** @typedef {{ district: string; state: string; lat: number; lon: number }} Place */
/** @typedef {{ district: string; state: string; km: number; far: boolean }} Nearest */

/** Beyond this distance the nearest district is shown with a warning instead of chosen silently. */
export const FAR_KM = 100;

const R = 6371; // km

/**
 * Great-circle distance in km between two lat/lon points (haversine formula).
 * Accurate to well under 1% at these distances, which is plenty for picking the nearest district.
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * The district whose headquarters is closest to (lat, lon), with the distance and a `far` flag
 * when it's more than FAR_KM away (the user is probably outside the data's area).
 * Returns null for invalid coordinates. Tested in tests/geo.test.ts.
 */
export function nearestDistrict(lat, lon, places) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  let best = null;
  for (const p of places) {
    const km = haversineKm(lat, lon, p.lat, p.lon);
    if (!best || km < best.km) best = { district: p.district, state: p.state, km, far: km > FAR_KM };
  }
  return best;
}

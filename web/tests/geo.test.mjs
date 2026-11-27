// Run: node --experimental-strip-types --test tests/geo.test.ts   (or: npm test)
// Unit tests for the nearest-district logic behind "Use my location". They read the same
// coordinates file the pipeline uses, so a bad coordinate edit is caught here too.
// Cases cover exact centres, close neighbour pairs, a point far outside the data's area,
// and invalid input.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { haversineKm, nearestDistrict } from "../lib/geo.js";

const csv = readFileSync(new URL("../../src/analytics/reference/district_coordinates.csv", import.meta.url), "utf8");
const places = csv
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [district, state, lat, lon] = line.split(",");
    return { district, state, lat: Number(lat), lon: Number(lon) };
  });

test("has all 18 districts", () => assert.equal(places.length, 18));

test("haversine: Amritsar to Ludhiana is ~125 km", () => {
  const km = haversineKm(31.6333, 74.8667, 30.909, 75.8516);
  assert.ok(km > 115 && km < 135, `got ${km}`);
});

test("a point at a district centre maps to that district", () => {
  for (const p of places) {
    const n = nearestDistrict(p.lat, p.lon, places);
    assert.equal(n.district, p.district);
    assert.ok(n.km < 0.01);
    assert.equal(n.far, false);
  }
});

test("close pair: Karnal vs Kurukshetra (~32 km apart)", () => {
  // just north of Karnal city -> Karnal; just south of Kurukshetra -> Kurukshetra
  assert.equal(nearestDistrict(29.74, 76.97, places).district, "Karnal");
  assert.equal(nearestDistrict(29.92, 76.85, places).district, "Kurukshetra");
});

test("close pair: Saharanpur vs Muzaffarnagar", () => {
  assert.equal(nearestDistrict(29.9, 77.56, places).district, "Saharanpur");
  assert.equal(nearestDistrict(29.52, 77.7, places).district, "Muzaffarnagar");
});

test("Chandigarh -> Ambala, within range", () => {
  const n = nearestDistrict(30.7333, 76.7794, places);
  assert.equal(n.district, "Ambala");
  assert.equal(n.far, false);
});

test("far away (Mumbai) -> nearest flagged as far", () => {
  const n = nearestDistrict(19.076, 72.8777, places);
  assert.equal(n.far, true);
  assert.ok(n.km > 900);
});

test("invalid coordinates return null", () => {
  assert.equal(nearestDistrict(NaN, 76, places), null);
  assert.equal(nearestDistrict(95, 76, places), null);
});

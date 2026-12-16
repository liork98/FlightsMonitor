import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCATIONS } from "../public/airport-locations.js";
import { distanceKm, nearbyAirports } from "../public/airport-nearby.js";
import { AIRPORTS } from "../public/airports.js";

const near = (destination, km, origin = "TLV") => nearbyAirports(origin, destination, km);
const codes = (...args) => near(...args).map((airport) => airport.code);
const picked = (...args) => near(...args).filter((airport) => airport.preselected).map((airport) => airport.code);

test("every airport has a location", () => {
  assert.deepEqual(Object.keys(LOCATIONS), Object.keys(AIRPORTS));
});

test("distances are right", () => {
  assert.ok(Math.abs(distanceKm("LHR", "CDG") - 348) < 5);
});

test("preselects the airports people would use", () => {
  assert.deepEqual(picked("MXP", 100), ["LIN", "BGY", "TRN"]);
  assert.deepEqual(picked("LHR", 100), ["LCY", "LGW", "LTN"]);
  assert.ok(picked("VIE", 250).includes("BTS") && picked("VIE", 250).includes("BUD")); // Other countries.
  assert.deepEqual(picked("LCA", 250), ["PFO"]);
});

test("leaves out places Israelis can't go", () => {
  const tel = codes("TLV", 500, "ATH");
  for (const code of ["BEY", "DAM"]) assert.ok(!tel.includes(code), code);
  assert.ok(!codes("LCA", 500).includes("ECN"));
  assert.ok(!codes("DXB", 250).includes("BND"));
});

test("leaves out small airfields, the origin and the destination", () => {
  assert.ok(!codes("JFK", 100).includes("TEB"));
  assert.ok(!codes("LCA", 500).includes("TLV"));
  assert.ok(!codes("MXP", 500).includes("MXP"));
});

test("a saved choice stays listed outside the distance", () => {
  assert.ok(nearbyAirports("TLV", "MXP", 100, ["VCE"]).some((airport) => airport.code === "VCE"));
});

test("never suggests more than 12", () => {
  for (const code of ["LHR", "AMS", "VIE", "CDG", "JFK"]) assert.ok(codes(code, 500).length <= 12, code);
});

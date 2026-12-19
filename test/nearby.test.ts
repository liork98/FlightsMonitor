import assert from "node:assert/strict";
import { test } from "node:test";
import { pickNearbyDrop } from "../src/nearby.ts";
import { HOUR } from "../src/time.ts";
import type { NearbyPrice } from "../src/types.ts";
import { InputError, parseNearby } from "../src/validation.ts";

const now = 1000 * HOUR;
const row = (airport: string, price: number, hoursAgo = 0, tried = 0): NearbyPrice => ({
  id: 1, watch_id: 1, airport, at: now - hoursAgo * HOUR, price, depart: "2027-03-01", return_date: null, tried,
});
const usually = (airport: string, price: number) => [10, 20, 30].map((hours) => row(airport, price, hours));
const pick = (rows: NearbyPrice[], mainPrice = 900) => pickNearbyDrop(rows, ["BGY", "LIN"], mainPrice, 15, now);

test("finds a nearby drop that beats the destination", () => {
  assert.equal(pick([...usually("BGY", 1000), row("BGY", 600)])?.current.airport, "BGY");
});

test("an airport that is always cheaper is not a drop", () => {
  assert.equal(pick([...usually("BGY", 500), row("BGY", 500)]), null);
});

test("a drop that is still dearer than the destination is ignored", () => {
  assert.equal(pick([...usually("BGY", 1500), row("BGY", 1000)]), null);
});

test("each airport is judged against its own history", () => {
  assert.equal(pick([...usually("LIN", 1000), row("BGY", 600)]), null);
});

test("takes the cheapest drop, only from selected airports", () => {
  const rows = [...usually("BGY", 1000), ...usually("LIN", 1000), ...usually("TRN", 1000)];
  assert.equal(pick([...rows, row("BGY", 700), row("LIN", 600), row("TRN", 100)])?.current.airport, "LIN");
});

test("does not confirm the same nearby drop again within a day", () => {
  const rows = [...usually("BGY", 1000), row("BGY", 600, 5, 1)];
  assert.equal(pick([...rows, row("BGY", 600)]), null);
  assert.ok(pick([...rows, row("BGY", 500)]));
});

test("validates nearby airports", () => {
  assert.equal(parseNearby(undefined, "TLV", "MXP"), "");
  assert.equal(parseNearby(["bgy", "LIN", "BGY"], "TLV", "MXP"), "BGY,LIN");
  for (const bad of ["BGY", ["MXP"], ["TLV"], ["X"], ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF"]]) {
    assert.throws(() => parseNearby(bad, "TLV", "MXP"), InputError);
  }
});

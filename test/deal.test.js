import assert from "node:assert/strict";
import { test } from "node:test";
import { summarize } from "../public/deal.js";
import { place } from "../public/places.js";

const watch = {
  active: 1, error: null, note: null, carry_on: 1, checked_bag: 1, extras: 150,
  threshold: 15, usual: 960, verified: null, history: [{ at: 5, price: 640 }],
};

test("shows the confirmed price with bags, matching the alert", () => {
  const card = summarize({ ...watch, verified: { at: 5, total: 790 } });
  assert.equal(card.price, 790);
  assert.equal(card.estimated, false);
  assert.equal(card.status.text, "29% off");
});

test("marks an older bag fee as an estimate", () => {
  const card = summarize({ ...watch, history: [{ at: 6, price: 950 }], verified: { at: 5, total: 790 } });
  assert.equal(card.price, 1100);
  assert.equal(card.estimated, true);
  assert.equal(card.status.text, "Usual price");
});

test("never claims bags are included when the fee is unknown", () => {
  assert.equal(summarize({ ...watch, extras: null }).caption, "before bags");
});

test("shows problems before prices", () => {
  assert.equal(summarize({ ...watch, active: 0 }).status.text, "Paused");
  assert.equal(summarize({ ...watch, error: "x" }).status.text, "Check failed");
  assert.equal(summarize({ ...watch, note: "not a deal" }).status.text, "Possible drop");
  assert.equal(summarize({ ...watch, usual: null }).status.text, "Learning prices");
});

test("finds flags and cities, and tolerates unknown codes", () => {
  assert.deepEqual([place("ATH").flag, place("ATH").city], ["🇬🇷", "Athens"]);
  assert.equal(place("ZZZ").known, false);
});

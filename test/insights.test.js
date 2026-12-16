import assert from "node:assert/strict";
import { test } from "node:test";
import { duration, latestChecks, nextCheck, overview, priceStats, searchUsage, timeAgo, tripFacts } from "../public/insights.js";

const HOUR = 3_600_000;
const now = Date.parse("2026-12-16T20:00:00Z");
const watch = {
  active: 1, checked_at: now - HOUR, retry_at: 0, threshold: 15, carry_on: 1, checked_bag: 0, extras: 150,
  usual: 960, error: null, note: null, verified: { at: now - HOUR, total: 790 }, nearby: [],
  history: [
    { at: now - 14 * HOUR, price: 960, depart: "2027-03-03", return_date: "2027-03-08" },
    { at: now - HOUR, price: 640, depart: "2027-03-03", return_date: "2027-03-08" },
  ],
};

test("card numbers include bags and match the alert rule", () => {
  assert.deepEqual(priceStats(watch), { usual: 1110, lowest: 790, alertAt: 943, change: -320 });
});

test("numbers that aren't known yet are empty", () => {
  const unchecked = { ...watch, history: [], usual: null, verified: null };
  assert.deepEqual(priceStats(unchecked), { usual: null, lowest: null, alertAt: null, change: null });
  assert.deepEqual(tripFacts(unchecked, now), { nights: null, daysAway: null });
});

test("trip length and days to go", () => {
  assert.deepEqual(tripFacts(watch, now), { nights: 5, daysAway: 77 });
  const oneWay = { ...watch, history: [{ ...watch.history[0], return_date: null }] };
  assert.equal(tripFacts(oneWay, now).nights, null);
});

test("next check follows the interval, retries and pauses", () => {
  assert.equal(nextCheck(watch, 17, now), now + 16 * HOUR);
  assert.equal(nextCheck({ ...watch, retry_at: now + 20 * HOUR }, 17, now), now + 20 * HOUR);
  assert.equal(nextCheck({ ...watch, checked_at: null }, 17, now), now);
  assert.equal(nextCheck({ ...watch, active: 0 }, 17, now), null);
});

test("overview counts deals and leaves paused flights out", () => {
  const summary = overview([watch, { ...watch, active: 0 }], 17, now);
  assert.equal(summary.active, 1);
  assert.equal(summary.paused, 1);
  assert.equal(summary.deals.length, 1);
  assert.equal(summary.best.saving, 320);
});

test("latest checks are newest first, with the change", () => {
  const checks = latestChecks([watch]);
  assert.deepEqual(checks.map((check) => check.change), [-320, null]);
  assert.equal(checks[0].price, 790);
});

test("search usage and times", () => {
  assert.equal(searchUsage({ searchesLeft: 200, searchesPerRound: 4, intervalHours: 17 }).perMonth, 175);
  assert.equal(timeAgo(now - 1000, now), "just now");
  assert.equal(duration(5 * HOUR), "5h");
  assert.equal(duration(72 * HOUR), "3 days");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { bagFee, luggageCost } from "../src/baggage.ts";
import { checkInterval, MAX_SEARCHES_PER_ROUND, scanCost } from "../src/budget.ts";
import { isDrop, isWorthRepeating, MIN_HISTORY, usualPrice, WINDOW } from "../src/rules.ts";
import { cheapestWithLuggage } from "../src/serpapi.ts";
import { HOUR, MINUTE, todayInIsrael } from "../src/time.ts";
import { parseWatch } from "../src/validation.ts";

test("reads the luggage formats from SerpApi's docs", () => {
  assert.equal(bagFee(["1 free carry-on"], "carry_on"), 0);
  assert.equal(bagFee(["1st checked bag: 99"], "checked"), 99);
  assert.equal(bagFee(["1st checked bag: 99-187"], "checked"), 187);
  assert.equal(bagFee(["1st checked bag up to 23 kg free"], "checked"), 0);
  assert.equal(bagFee(["1st checked bag up to 23 kg: ₪1,234"], "checked"), 1234);
  assert.equal(bagFee(["1 free checked bag"], "checked"), 0);
});

test("unknown luggage is never treated as free", () => {
  assert.equal(bagFee(undefined, "checked"), null);
  assert.equal(bagFee(["1 free carry-on"], "checked"), null);
  assert.equal(bagFee(["1st checked bag up to 23 kg"], "checked"), null);
  assert.equal(bagFee(["Carry-on not included"], "carry_on"), null);
  assert.equal(bagFee(["1 free personal item"], "carry_on"), null);
  assert.equal(bagFee(["2nd checked bag: 80", "11 checked bags: 500"], "checked"), null);
});

test("luggage is charged per passenger", () => {
  assert.equal(luggageCost(["1 carry-on: 50", "1st checked bag: 100"], ["carry_on", "checked"], 3), 450);
});

test("picks the cheapest option after luggage, not before", () => {
  const options = [
    { together: { price: 500, baggage_prices: ["1st checked bag: 300"] } },
    { together: { price: 650, baggage_prices: ["1st checked bag up to 23 kg free"] } },
    { together: { price: 100 } },
  ];
  assert.equal(cheapestWithLuggage(options, undefined, ["checked"], 1), 650);
});

test("separate tickets pay for bags on both legs", () => {
  const option = {
    separate_tickets: true,
    together: { price: 300 },
    departing: { baggage_prices: ["1st checked bag: 40"] },
    returning: { baggage_prices: ["1st checked bag: 60"] },
  };
  assert.equal(cheapestWithLuggage([option], undefined, ["checked"], 1), 400);
});

test("a drop needs history and is inclusive at the threshold", () => {
  assert.equal(usualPrice([1000, 1000]), null);
  assert.equal(usualPrice([900, 5000, 1000]), 1000);
  assert.equal(usualPrice([900, 1000, 1100, 1200]), 1050);
  assert.equal(isDrop(850, 1000, 15), true);
  assert.equal(isDrop(851, 1000, 15), false);
  assert.equal(isDrop(1, null, 15), false);
});

test("repeats an alert only when at least 5% cheaper", () => {
  assert.equal(isWorthRepeating(800, null), true);
  assert.equal(isWorthRepeating(780, 800), false);
  assert.equal(isWorthRepeating(760, 800), true);
});

test("every allowed load fits the free plan and still collects enough history", () => {
  for (let load = 1; load <= MAX_SEARCHES_PER_ROUND; load++) {
    const interval = checkInterval(load);
    assert.ok((load * 31 * 24 * HOUR) / interval <= 180, `load ${load} is over budget`);
    const actual = interval + 15 * MINUTE; // Cron runs every 15 minutes.
    assert.ok(Math.floor(WINDOW / actual) >= MIN_HISTORY, `load ${load} has too little history`);
  }
  assert.equal(scanCost({ round_trip: 1, min_nights: 5, max_nights: 7, nearby: "" }), 3);
  assert.equal(scanCost({ round_trip: 1, min_nights: 5, max_nights: 7, nearby: "BGY,LIN" }), 4);
});

const now = Date.parse("2026-12-16T20:00:00Z");
const valid = {
  origin: "tlv", destination: "ATH", round_trip: true, earliest: "2027-03-01", latest: "2027-03-31",
  min_nights: 5, max_nights: 7, max_stops: 1, adults: 1, carry_on: true, checked_bag: true, threshold: 15,
};

test("validates watches", () => {
  assert.equal(parseWatch(valid, now).origin, "TLV");
  const invalid = [
    { destination: "TLV" }, { earliest: "2027-02-31" }, { earliest: "2026-12-16" }, { latest: "2027-06-30" },
    { max_nights: 12 }, { max_stops: 3 }, { adults: 0 }, { threshold: "15" },
  ];
  for (const change of invalid) assert.throws(() => parseWatch({ ...valid, ...change }, now), JSON.stringify(change));
});

test("uses Israel's date", () => {
  assert.equal(todayInIsrael(Date.parse("2026-12-16T22:30:00Z")), "2026-12-17");
});

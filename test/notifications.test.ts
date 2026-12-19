import assert from "node:assert/strict";
import { test } from "node:test";
import { isMuted, isQuiet, parseSettings, withAge } from "../src/notifications.ts";
import { HOUR } from "../src/time.ts";

const settings = { enabled: 1, price_drops: 1, problems: 1, quiet: 1, quiet_from: "22:00", quiet_until: "08:00" };
const at = (iso: string) => Date.parse(iso);

test("quiet hours can pass midnight, in Israel's winter time", () => {
  assert.equal(isQuiet(settings, at("2026-12-16T19:59:00Z")), false); // 21:59
  assert.equal(isQuiet(settings, at("2026-12-16T20:00:00Z")), true); // 22:00
  assert.equal(isQuiet(settings, at("2026-12-16T22:00:00Z")), true); // 00:00
  assert.equal(isQuiet(settings, at("2026-12-17T05:59:00Z")), true); // 07:59
  assert.equal(isQuiet(settings, at("2026-12-17T06:00:00Z")), false); // 08:00
});

test("quiet hours follow Israel's summer time", () => {
  assert.equal(isQuiet(settings, at("2027-07-01T19:00:00Z")), true); // 22:00
  assert.equal(isQuiet(settings, at("2027-07-02T05:00:00Z")), false); // 08:00
});

test("quiet hours within one day", () => {
  const daytime = { ...settings, quiet_from: "09:00", quiet_until: "17:00" };
  assert.equal(isQuiet(daytime, at("2026-12-16T10:00:00Z")), true);
  assert.equal(isQuiet(daytime, at("2026-12-16T20:00:00Z")), false);
  assert.equal(isQuiet({ ...daytime, quiet: 0 }, at("2026-12-16T10:00:00Z")), false);
});

test("muting by everything, by flight and by type", () => {
  assert.equal(isMuted(settings, 1, 500), false);
  assert.equal(isMuted({ ...settings, enabled: 0 }, 1, 500), true);
  assert.equal(isMuted(settings, 0, 500), true);
  assert.equal(isMuted({ ...settings, price_drops: 0 }, 1, 500), true);
  assert.equal(isMuted({ ...settings, price_drops: 0 }, 1, null), false);
  assert.equal(isMuted({ ...settings, problems: 0 }, 1, null), true);
});

test("a late price says how old it is", () => {
  assert.equal(withAge("Drop", 500, 0, 1000), "Drop");
  assert.match(withAge("Drop", 500, 0, 7 * HOUR), /7 hours ago/);
  assert.equal(withAge("Problem", null, 0, 7 * HOUR), "Problem");
});

test("validates settings", () => {
  assert.deepEqual(parseSettings({ quiet: false, id: 2 }, settings), { quiet: 0 });
  for (const bad of [{ quiet: "yes" }, { quiet_from: "24:00" }, { quiet_from: "8:00" }, { quiet_from: "08:00" }]) {
    assert.throws(() => parseSettings(bad, settings), JSON.stringify(bad));
  }
});

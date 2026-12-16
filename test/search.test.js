import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAirport, searchAirports } from "../public/airport-search.js";
import { DETAILS } from "../public/airport-details.js";
import { AIRPORTS } from "../public/airports.js";

const first = (text) => searchAirports(text)[0]?.code;
const codes = (text) => searchAirports(text).map((airport) => airport.code);

test("finds the airport people mean", () => {
  const expected = {
    athens: "ATH", "Athens ": "ATH", ath: "ATH", rome: "FCO", roma: "FCO", barcelona: "BCN", bar: "BCN",
    london: "LHR", "london gatwick": "LGW", heathrow: "LHR", lon: "LHR", paris: "CDG", par: "CDG",
    milan: "MXP", mil: "MXP", "new york": "JFK", nyc: "JFK", newark: "EWR", tokyo: "HND", bali: "DPS",
    goa: "GOI", genoa: "GOA", santorini: "JTR", "koh samui": "USM", "tel aviv": "TLV", "ben gurion": "TLV",
    "sao paulo": "GRU", krakow: "KRK", malaga: "AGP", chisinau: "RMO", kiv: "RMO", bucharest: "OTP",
    crete: "HER", venice: "VCE", venezia: "VCE", napoli: "NAP", larn: "LCA", bcn: "BCN",
  };
  for (const [text, code] of Object.entries(expected)) assert.equal(first(text), code, text);
});

test("finds countries", () => {
  const expected = { greece: "ATH", italy: "FCO", uk: "LHR", usa: "JFK", holland: "AMS", turkey: "IST", israel: "TLV" };
  for (const [text, code] of Object.entries(expected)) assert.equal(first(text), code, text);
});

test("lists every main airport of a big city", () => {
  for (const code of ["LHR", "LGW", "STN", "LTN", "LCY"]) assert.ok(codes("london").includes(code), code);
  for (const code of ["MXP", "BGY", "LIN"]) assert.ok(codes("milan").includes(code), code);
});

test("leaves heliports out of city searches", () => {
  for (const code of ["JRA", "TSS", "NYS"]) assert.ok(!codes("new york").includes(code), code);
});

test("forgives typos", () => {
  const expected = { atens: "ATH", barselona: "BCN", budapst: "BUD" };
  for (const [text, code] of Object.entries(expected)) assert.equal(first(text), code, text);
});

test("every airport can be found by its code", () => {
  const missing = Object.keys(AIRPORTS).filter((code) => !codes(code).includes(code));
  assert.deepEqual(missing, []);
});

test("every popular airport can be found by its city", () => {
  const popular = Object.keys(DETAILS).filter((code) => DETAILS[code][0] < 1000);
  const missing = popular.filter((code) => !codes(AIRPORTS[code].slice(2)).includes(code));
  assert.deepEqual(missing, []);
});

test("does not guess when the text is ambiguous", () => {
  assert.equal(resolveAirport("london"), null);
  assert.equal(resolveAirport("bar"), null);
  assert.equal(resolveAirport("xqxqxq"), null);
  assert.equal(resolveAirport(""), null);
  assert.equal(resolveAirport("bcn"), "BCN");
});

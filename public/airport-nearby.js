import { DETAILS } from "./airport-details.js";
import { LOCATIONS } from "./airport-locations.js";
import { AIRPORTS } from "./airports.js";
import { place } from "./places.js";

// Not suggested, as the app is for travelers from Israel: countries that Israelis can't enter,
// either by their own rules or by Israeli law. Review this if those rules change.
const EXCLUDED_COUNTRIES = new Set("AF BD BN DZ IQ IR KW LB LY MV MY PK SA SO SY YE".split(" "));
// Arriving through Ercan is an illegal entry under the law of the Republic of Cyprus.
const EXCLUDED_AIRPORTS = new Set(["ECN"]);

const POPULAR = 1000;
const MAIN_AIRPORTS = 2000; // Below this rank: hand-picked or a large airport.
const SUGGESTIONS = 12;
const PRESELECTED = 3;
export const MAX_NEARBY = 5;

export function distanceKm(a, b) {
  const [latA, lonA, latB, lonB] = [...LOCATIONS[a], ...LOCATIONS[b]].map((degrees) => (degrees * Math.PI) / 180);
  const h =
    Math.sin((latB - latA) / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin((lonB - lonA) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/**
 * Airports near the destination, closest first. Well-known ones start out selected.
 * Airports in `keep` are always listed, so a saved choice can be seen and removed.
 */
export function nearbyAirports(origin, destination, radius, keep = []) {
  if (!Object.hasOwn(LOCATIONS, destination)) return [];

  const all = Object.keys(LOCATIONS)
    .filter((code) => code !== origin && code !== destination)
    .map((code) => ({ code, km: distanceKm(destination, code), rank: DETAILS[code][0] }));
  const suggested = all
    .filter(({ code, km, rank }) =>
      km <= radius &&
      rank < MAIN_AIRPORTS &&
      !EXCLUDED_AIRPORTS.has(code) &&
      !EXCLUDED_COUNTRIES.has(AIRPORTS[code].slice(0, 2)))
    .sort((a, b) => a.km - b.km);

  // Keep every popular one, then fill up with the closest of the rest.
  const popular = suggested.filter((airport) => airport.rank < POPULAR).slice(0, SUGGESTIONS);
  const others = suggested.filter((airport) => airport.rank >= POPULAR).slice(0, SUGGESTIONS - popular.length);
  const kept = all.filter(({ code }) => keep.includes(code) && ![...popular, ...others].some((a) => a.code === code));
  const preselected = popular.slice(0, PRESELECTED).map((airport) => airport.code);

  return [...popular, ...others, ...kept]
    .sort((a, b) => a.km - b.km)
    .map(({ code, km }) => ({
      ...place(code),
      name: DETAILS[code][1],
      km: Math.max(1, Math.round(km)),
      preselected: preselected.includes(code),
    }));
}

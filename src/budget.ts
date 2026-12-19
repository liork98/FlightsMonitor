import { HOUR } from "./time.ts";
import type { WatchInput } from "./types.ts";

// SerpApi free plan is 250 searches/month. Routine scans may use 180 of them,
// the rest is kept for luggage lookups and confirming drops.
const SCAN_BUDGET = 180;
const HOURS_PER_MONTH = 31 * 24;

/** Above this, checks are so far apart that there is too little history for a 7-day median. */
export const MAX_SEARCHES_PER_ROUND = 11;

type Costed = Pick<WatchInput, "round_trip" | "min_nights" | "max_nights" | "nearby">;

/** A scan costs one calendar search per trip length, plus one for all nearby airports together. */
export const scanCost = (w: Costed) =>
  (w.round_trip ? w.max_nights - w.min_nights + 1 : 1) + (w.nearby ? 1 : 0);

export function checkInterval(searchesPerRound: number): number {
  return Math.max(6, Math.ceil((searchesPerRound * HOURS_PER_MONTH) / SCAN_BUDGET)) * HOUR;
}

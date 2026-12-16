import { DAY } from "./time.ts";

export const WINDOW = 7 * DAY;
export const MIN_HISTORY = 3;

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function usualPrice(previous: number[]): number | null {
  return previous.length < MIN_HISTORY ? null : median(previous);
}

export function isDrop(price: number, usual: number | null, percent: number): boolean {
  // Compared in whole numbers, because 1000 * (1 - 0.15) is not exactly 850.
  return usual !== null && price * 100 <= usual * (100 - percent);
}

/** After an alert, stay quiet for a week unless it gets at least 5% cheaper again. */
export function isWorthRepeating(price: number, lastAlerted: number | null): boolean {
  return lastAlerted === null || price * 100 <= lastAlerted * 95;
}

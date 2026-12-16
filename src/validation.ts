import { addDays, daysBetween, isDate, todayInIsrael } from "./time.ts";
import type { WatchInput } from "./types.ts";

export class InputError extends Error {}

const MAX_PERIOD_DAYS = 62;

function integer(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new InputError(`${name} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

function airport(value: unknown, name: string): string {
  const code = String(value ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new InputError(`${name} must be a 3-letter airport code, like TLV`);
  return code;
}

const MAX_NEARBY = 5;

export function parseNearby(value: unknown, origin: string, destination: string): string {
  if (value === undefined) return "";
  if (!Array.isArray(value) || value.length > MAX_NEARBY) {
    throw new InputError(`Choose up to ${MAX_NEARBY} nearby airports`);
  }
  const codes = value.map((code) => airport(code, "Nearby airport"));
  if (codes.includes(origin) || codes.includes(destination)) {
    throw new InputError("Nearby airports must differ from the route's own airports");
  }
  return [...new Set(codes)].join(",");
}

export const parseThreshold = (value: unknown) => integer(value, "Drop percent", 5, 70);

export function parseWatch(body: Record<string, unknown>, now: number): WatchInput {
  const origin = airport(body.origin, "From");
  const destination = airport(body.destination, "To");
  if (origin === destination) throw new InputError("From and To must be different");

  const { earliest, latest } = body;
  if (!isDate(earliest) || !isDate(latest)) throw new InputError("Choose both dates");
  const today = todayInIsrael(now);
  if (earliest <= today) throw new InputError("The earliest departure must be after today");
  if (latest < earliest) throw new InputError("The latest departure is before the earliest one");
  if (daysBetween(earliest, latest) >= MAX_PERIOD_DAYS) {
    throw new InputError(`The departure period can be up to ${MAX_PERIOD_DAYS} days`);
  }
  if (latest > addDays(today, 330)) throw new InputError("Flights are only listed about 11 months ahead");

  const roundTrip = body.round_trip === true;
  const minNights = roundTrip ? integer(body.min_nights, "Minimum nights", 1, 30) : 0;
  const maxNights = roundTrip ? integer(body.max_nights, "Maximum nights", minNights, 30) : 0;
  if (maxNights - minNights > 4) throw new InputError("Nights can span up to 5 options, for example 5 to 9");

  return {
    origin,
    destination,
    round_trip: Number(roundTrip),
    earliest,
    latest,
    min_nights: minNights,
    max_nights: maxNights,
    max_stops: body.max_stops === null ? null : integer(body.max_stops, "Connections", 0, 2),
    adults: integer(body.adults, "Passengers", 1, 6),
    carry_on: Number(body.carry_on === true),
    checked_bag: Number(body.checked_bag === true),
    threshold: parseThreshold(body.threshold),
    nearby: parseNearby(body.nearby, origin, destination),
  };
}

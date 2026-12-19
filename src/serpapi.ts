import { luggageCost, type Bag } from "./baggage.ts";
import { addDays } from "./time.ts";
import type { DatePrice, Env, Quote, WatchInput } from "./types.ts";

type SearchEnv = Pick<Env, "SERPAPI_KEY" | "SERPAPI_URL">;

interface Itinerary {
  flights: { airline: string; arrival_airport?: { id?: string } }[];
  price?: number;
  departure_token?: string;
  booking_token?: string;
}

interface Fare {
  price?: number;
  baggage_prices?: string[];
}

export interface BookingOption {
  separate_tickets?: boolean;
  together?: Fare;
  departing?: Fare;
  returning?: Fare;
}

interface SearchResponse {
  error?: string;
  search_metadata?: { status?: string; google_flights_url?: string };
  prices?: { outbound_date: string; return_date?: string; price?: number }[];
  best_flights?: Itinerary[];
  other_flights?: Itinerary[];
  baggage_prices?: { together?: string[]; departing?: string[]; returning?: string[] };
  booking_options?: BookingOption[];
}

async function request<T extends { error?: string }>(
  env: SearchEnv,
  path: string,
  params: Record<string, string>,
): Promise<T> {
  if (!env.SERPAPI_KEY) throw new Error("SERPAPI_KEY is not set");
  const query = new URLSearchParams({ ...params, api_key: env.SERPAPI_KEY });
  const response = await fetch(`${env.SERPAPI_URL || "https://serpapi.com"}${path}?${query}`, {
    signal: AbortSignal.timeout(45_000),
  });
  const body = await response.json<T>().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(`SerpApi ${response.status}: ${body?.error ?? "unexpected response"}`);
  }
  return body;
}

async function search(env: SearchEnv, params: Record<string, string>): Promise<SearchResponse> {
  const body = await request<SearchResponse>(env, "/search.json", params);
  if (body.search_metadata?.status === "Error") throw new Error(`SerpApi: ${body.error}`);
  // "No results" also arrives in `error`, but with a Success status.
  return body;
}

export async function searchesLeft(env: SearchEnv): Promise<number> {
  const account = await request<{ error?: string; total_searches_left?: number }>(env, "/account.json", {});
  if (typeof account.total_searches_left !== "number") throw new Error("SerpApi did not report the remaining quota");
  return account.total_searches_left;
}

function commonParams(w: WatchInput): Record<string, string> {
  return {
    departure_id: w.origin,
    arrival_id: w.destination,
    type: w.round_trip ? "1" : "2",
    adults: String(w.adults),
    // SerpApi: 0 = any, 1 = nonstop, 2 = up to one stop, 3 = up to two.
    stops: String(w.max_stops === null ? 0 : w.max_stops + 1),
    currency: "ILS",
    gl: "il",
    hl: "en",
  };
}

/** The cheapest departure and return dates in the watch's period, without luggage. */
export async function cheapestDates(env: SearchEnv, w: WatchInput, from: string): Promise<DatePrice | null> {
  const lengths = w.round_trip
    ? Array.from({ length: w.max_nights - w.min_nights + 1 }, (_, i) => w.min_nights + i)
    : [0];

  const responses = await Promise.all(
    lengths.map((nights) =>
      search(env, {
        ...commonParams(w),
        engine: "google_flights_calendar",
        date_range_start: from,
        date_range_end: w.latest,
        ...(w.round_trip && { round_trip_days: String(nights) }),
      }),
    ),
  );

  let best: DatePrice | null = null;
  responses.forEach((response, i) => {
    for (const entry of response.prices ?? []) {
      if (!entry.price || entry.outbound_date < from || entry.outbound_date > w.latest) continue;
      if (best && entry.price >= best.price) continue;
      best = {
        price: entry.price,
        depart: entry.outbound_date,
        returnDate: w.round_trip ? (entry.return_date ?? addDays(entry.outbound_date, lengths[i]!)) : null,
      };
    }
  });
  return best;
}

function cheapestItinerary(response: SearchResponse, maxStops: number | null): Itinerary | null {
  let best: Itinerary | null = null;
  for (const item of [...(response.best_flights ?? []), ...(response.other_flights ?? [])]) {
    if (!item.price || !item.flights?.length) continue;
    if (maxStops !== null && item.flights.length - 1 > maxStops) continue;
    if (!best || item.price < best.price!) best = item;
  }
  return best;
}

/** The cheapest price to each of several airports, from a single search on fixed dates. */
export async function cheapestPerAirport(
  env: SearchEnv,
  w: WatchInput,
  dates: DatePrice,
  airports: string[],
): Promise<{ airport: string; price: number }[]> {
  const response = await search(env, {
    ...commonParams(w),
    engine: "google_flights",
    arrival_id: airports.join(","),
    outbound_date: dates.depart,
    ...(dates.returnDate && { return_date: dates.returnDate }),
    sort_by: "2",
  });

  const cheapest = new Map<string, number>();
  for (const item of [...(response.best_flights ?? []), ...(response.other_flights ?? [])]) {
    if (!item.price || !item.flights?.length) continue;
    if (w.max_stops !== null && item.flights.length - 1 > w.max_stops) continue;
    const airport = item.flights.at(-1)!.arrival_airport?.id; // The last segment, as others are layovers.
    if (!airport || !airports.includes(airport)) continue;
    cheapest.set(airport, Math.min(item.price, cheapest.get(airport) ?? Infinity));
  }
  return [...cheapest].map(([airport, price]) => ({ airport, price }));
}

export function requiredBags(w: WatchInput): Bag[] {
  const bags: Bag[] = [];
  if (w.carry_on) bags.push("carry_on");
  if (w.checked_bag) bags.push("checked");
  return bags;
}

/** Number of searches `verify` makes. */
export function verifyCost(w: WatchInput): number {
  if (!requiredBags(w).length) return 1;
  return w.round_trip ? 3 : 2;
}

export function cheapestWithLuggage(
  options: BookingOption[],
  shared: SearchResponse["baggage_prices"],
  bags: Bag[],
  passengers: number,
): number | null {
  let best: number | null = null;
  for (const option of options) {
    const price = option.together?.price;
    if (!price) continue;

    let fee: number | null;
    if (option.separate_tickets) {
      const out = luggageCost(option.departing?.baggage_prices ?? shared?.departing, bags, passengers);
      const back = luggageCost(option.returning?.baggage_prices ?? shared?.returning, bags, passengers);
      fee = out === null || back === null ? null : out + back;
    } else {
      fee = luggageCost(option.together?.baggage_prices ?? shared?.together, bags, passengers);
    }
    if (fee !== null && (best === null || price + fee < best)) best = Math.ceil(price + fee);
  }
  return best;
}

/** Looks up a live price for specific dates, including the required luggage. */
export async function verify(env: SearchEnv, w: WatchInput, dates: DatePrice): Promise<Quote | null> {
  const params = {
    ...commonParams(w),
    engine: "google_flights",
    outbound_date: dates.depart,
    ...(dates.returnDate && { return_date: dates.returnDate }),
    sort_by: "2",
    // A drop must be confirmed with a live search, not SerpApi's one-hour cache.
    no_cache: "true",
  };

  const first = await search(env, params);
  const outbound = cheapestItinerary(first, w.max_stops);
  if (!outbound) return null;

  const quote: Quote = {
    ...dates,
    price: outbound.price!,
    total: null,
    airline: [...new Set(outbound.flights.map((f) => f.airline))].join(", "),
    stops: outbound.flights.length - 1,
    link: first.search_metadata?.google_flights_url ?? "https://www.google.com/travel/flights",
  };

  const bags = requiredBags(w);
  if (!bags.length) return { ...quote, total: quote.price };

  let selected: Itinerary | null = outbound;
  if (w.round_trip) {
    if (!outbound.departure_token) return quote;
    selected = cheapestItinerary(
      await search(env, { ...params, departure_token: outbound.departure_token }),
      w.max_stops,
    );
  }
  if (!selected?.booking_token) return quote;

  const booking = await search(env, { ...params, booking_token: selected.booking_token });
  return {
    ...quote,
    total: cheapestWithLuggage(booking.booking_options ?? [], booking.baggage_prices, bags, w.adults),
  };
}

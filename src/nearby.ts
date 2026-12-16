import { isDrop, isWorthRepeating, usualPrice, WINDOW } from "./rules.ts";
import { cheapestPerAirport, requiredBags, verify, verifyCost } from "./serpapi.ts";
import { DAY } from "./time.ts";
import type { DatePrice, Env, NearbyPrice, Quote, Watch } from "./types.ts";

export const nearbyCodes = (w: Pick<Watch, "nearby">) => (w.nearby ? w.nearby.split(",") : []);

/**
 * One search for all nearby airports, on the destination's cheapest dates.
 * The calendar can't be used here: it takes one airport, and doesn't say which airport a price is for.
 */
export async function scanNearby(env: Env, w: Watch, dates: DatePrice, now: number): Promise<void> {
  const codes = nearbyCodes(w);
  if (!codes.length) return;
  try {
    const found = await cheapestPerAirport(env, w, dates, codes);
    await env.DB.batch([
      env.DB.prepare("UPDATE watches SET nearby_error = NULL WHERE id = ?").bind(w.id),
      ...found.map(({ airport, price }) =>
        env.DB.prepare(
          "INSERT INTO nearby_prices (watch_id, airport, at, price, depart, return_date) VALUES (?, ?, ?, ?, ?, ?)",
        ).bind(w.id, airport, now, price, dates.depart, dates.returnDate),
      ),
    ]);
  } catch (error) {
    // Extra airports must never break watching the destination itself.
    await setNearbyError(env, w.id, error);
  }
}

export async function setNearbyError(env: Env, id: number, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  await env.DB.prepare("UPDATE watches SET nearby_error = ? WHERE id = ?").bind(message.slice(0, 300), id).run();
}

/**
 * The nearby airport worth confirming: it fell against its own usual price and is cheaper than the destination.
 * An airport that is always cheaper is not a sudden drop.
 */
export function pickNearbyDrop(
  rows: NearbyPrice[],
  codes: string[],
  mainPrice: number,
  percent: number,
  now: number,
): { current: NearbyPrice; usual: number } | null {
  let best: { current: NearbyPrice; usual: number } | null = null;
  for (const current of rows) {
    if (current.at !== now || !codes.includes(current.airport) || current.price >= mainPrice) continue;

    const earlier = rows.filter((r) => r.airport === current.airport && r.at < now && r.at >= now - WINDOW);
    const usual = usualPrice(earlier.map((r) => r.price));
    if (usual === null || !isDrop(current.price, usual, percent)) continue;

    const tried = earlier.filter((r) => r.tried && r.at > now - DAY).map((r) => r.price);
    if (!isWorthRepeating(current.price, tried.length ? Math.min(...tried) : null)) continue;

    if (!best || current.price < best.current.price) best = { current, usual };
  }
  return best;
}

export interface NearbyDeal {
  airport: string;
  quote: Quote;
  total: number;
  usual: number;
}

export async function findNearbyDeal(
  env: Env,
  w: Watch,
  mainPrice: number,
  searchesAvailable: number,
  now: number,
): Promise<NearbyDeal | null> {
  const codes = nearbyCodes(w);
  if (!codes.length) return null;

  const { results } = await env.DB.prepare(
    "SELECT * FROM nearby_prices WHERE watch_id = ? AND at >= ?",
  )
    .bind(w.id, now - WINDOW)
    .all<NearbyPrice>();
  const drop = pickNearbyDrop(results, codes, mainPrice, w.threshold, now);
  if (!drop) return null;
  if (searchesAvailable < verifyCost(w)) throw new Error("Not enough searches left to confirm a nearby drop");

  const { airport, depart, return_date, price, id } = drop.current;
  // Confirmed as a normal single-airport search, so both directions use the same airport.
  const quote = await verify(env, { ...w, destination: airport }, { price, depart, returnDate: return_date });
  await env.DB.prepare("UPDATE nearby_prices SET tried = 1 WHERE id = ?").bind(id).run();
  if (!quote || quote.total === null) return null;

  // Luggage is priced only for the destination, so its usual bag cost stands in for nearby airports.
  const extras = requiredBags(w).length ? (w.extras ?? 0) : 0;
  const usual = drop.usual + extras;
  if (!isDrop(quote.total, usual, w.threshold) || quote.total >= mainPrice + extras) return null;

  return { airport, quote, total: quote.total, usual };
}

export function nearbySummary(w: Watch, rows: NearbyPrice[], now: number) {
  return nearbyCodes(w).map((airport) => {
    const own = rows.filter((r) => r.watch_id === w.id && r.airport === airport);
    const current = own.find((r) => r.at === w.checked_at);
    const earlier = own.filter((r) => r !== current && r.at >= now - WINDOW && r.at < (w.checked_at ?? now));
    return {
      airport,
      price: current?.price ?? null,
      depart: current?.depart ?? null,
      return_date: current?.return_date ?? null,
      usual: usualPrice(earlier.map((r) => r.price)),
    };
  });
}

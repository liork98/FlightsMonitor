import { checkInterval, scanCost } from "./budget.ts";
import { findNearbyDeal, scanNearby, setNearbyError } from "./nearby.ts";
import { GIVE_UP_AFTER, isMuted, isQuiet, loadSettings, withAge } from "./notifications.ts";
import { isDrop, isWorthRepeating, usualPrice, WINDOW } from "./rules.ts";
import { cheapestDates, requiredBags, searchesLeft, verify, verifyCost } from "./serpapi.ts";
import { dropMessage, sendTelegram } from "./telegram.ts";
import { addDays, DAY, HOUR, MINUTE, todayInIsrael } from "./time.ts";
import type { DatePrice, Env, Watch } from "./types.ts";

const EXTRAS_MAX_AGE = 14 * DAY;
const EXTRAS_RETRY = 3 * DAY;
const RETRY_AFTER = 6 * HOUR;
const FAILURES_BEFORE_WARNING = 3;

export async function currentInterval(env: Env): Promise<number> {
  const { results } = await env.DB.prepare(
    "SELECT round_trip, min_nights, max_nights, nearby FROM watches WHERE active = 1",
  ).all<Watch>();
  return checkInterval(results.reduce((sum, w) => sum + scanCost(w), 0));
}

/** Takes a short lock so that cron and "Check now" cannot both spend searches on one watch. */
export async function claim(env: Env, id: number, now: number): Promise<boolean> {
  const result = await env.DB.prepare("UPDATE watches SET locked_until = ? WHERE id = ? AND locked_until <= ?")
    .bind(now + 3 * MINUTE, id, now)
    .run();
  return result.meta.changes === 1;
}

/** One watch per cron tick, to stay inside the Workers free-plan limits. */
export async function checkNextDue(env: Env, now: number): Promise<void> {
  const today = todayInIsrael(now);
  await env.DB.prepare("UPDATE watches SET active = 0, note = 'The dates have passed' WHERE active = 1 AND latest <= ?")
    .bind(today)
    .run();

  const watch = await env.DB.prepare(
    `SELECT * FROM watches
     WHERE active = 1 AND locked_until <= ?1 AND retry_at <= ?1 AND (checked_at IS NULL OR checked_at <= ?2)
     ORDER BY checked_at LIMIT 1`,
  )
    .bind(now, now - (await currentInterval(env)))
    .first<Watch>();

  if (watch && (await claim(env, watch.id, now))) await checkWatch(env, watch, now);
}

export async function checkWatch(env: Env, watch: Watch, now: number): Promise<void> {
  try {
    await scan(env, watch, now);
  } catch (error) {
    await recordFailure(env, watch, now, error instanceof Error ? error.message : String(error));
  }
}

async function scan(env: Env, w: Watch, now: number): Promise<void> {
  const cost = scanCost(w);
  const left = await searchesLeft(env);
  if (left < cost) throw new Error(`Not enough SerpApi searches left this month (${left})`);

  const tomorrow = addDays(todayInIsrael(now), 1);
  if (w.latest < tomorrow) throw new Error("The dates have passed");

  const best = await cheapestDates(env, w, w.earliest > tomorrow ? w.earliest : tomorrow);
  if (!best) throw new Error("No flights match these dates and filters");

  const { results } = await env.DB.prepare("SELECT price FROM prices WHERE watch_id = ? AND at >= ?")
    .bind(w.id, now - WINDOW)
    .all<{ price: number }>();
  const usual = usualPrice(results.map((row) => row.price));

  // Saved before verifying, so a failed verification does not lose the observation.
  await env.DB.batch([
    env.DB.prepare("INSERT INTO prices (watch_id, at, price, depart, return_date) VALUES (?, ?, ?, ?, ?)").bind(
      w.id, now, best.price, best.depart, best.returnDate,
    ),
    env.DB.prepare(
      "UPDATE watches SET checked_at = ?, retry_at = 0, failures = 0, error = NULL, note = NULL WHERE id = ?",
    ).bind(now, w.id),
  ]);

  await scanNearby(env, w, best, now);

  const spent = await followUpDestination(env, w, best, usual, left - cost, now);
  try {
    await followUpNearby(env, w, best, left - cost - spent, now);
  } catch (error) {
    await setNearbyError(env, w.id, error);
  }
}

/** Confirms a drop or refreshes the luggage cost. Returns how many searches that used. */
async function followUpDestination(
  env: Env,
  w: Watch,
  best: DatePrice,
  usual: number | null,
  available: number,
  now: number,
): Promise<number> {
  const needsLuggage = requiredBags(w).length > 0;
  let candidate = isDrop(best.price, usual, w.threshold);

  if (candidate) {
    // Don't spend searches confirming the same drop again and again.
    const triedRecently =
      w.candidate_at !== null && now - w.candidate_at < DAY && !isWorthRepeating(best.price, w.candidate_price);
    if (triedRecently) candidate = false;
  }

  const extrasDue =
    needsLuggage &&
    (w.extras_at === null || now - w.extras_at >= (w.extras === null ? EXTRAS_RETRY : EXTRAS_MAX_AGE));

  if (!candidate && !extrasDue) return 0;

  const spent = verifyCost(w);
  if (available < spent) {
    await setNote(env, w.id, "Not enough searches left to confirm the price");
    return 0;
  }

  const quote = await verify(env, w, best);
  if (!quote) {
    await setNote(env, w.id, "The calendar price was gone when re-checked");
  } else {
    await env.DB.prepare("UPDATE watches SET verified_json = ? WHERE id = ?")
      .bind(JSON.stringify({ ...quote, at: now }), w.id)
      .run();
  }
  const total = quote?.total ?? null;

  if (!candidate) {
    // Extras are only learned on normal days. A drop would distort the baseline.
    await env.DB.prepare("UPDATE watches SET extras = COALESCE(?, extras), extras_at = ? WHERE id = ?")
      .bind(total === null ? null : Math.max(0, total - best.price), now, w.id)
      .run();
    if (quote && total === null) await setNote(env, w.id, "Luggage price unknown for the cheapest flight");
    return spent;
  }

  await env.DB.prepare("UPDATE watches SET candidate_price = ?, candidate_at = ? WHERE id = ?")
    .bind(best.price, now, w.id)
    .run();
  if (!quote) return spent;
  if (total === null) {
    await setNote(env, w.id, "Possible drop, not alerted because the luggage price is unknown");
    return spent;
  }

  // The calendar has no luggage, so add the usual luggage cost before comparing.
  const usualTotal = usual! + (needsLuggage ? (w.extras ?? 0) : 0);
  if (!isDrop(total, usualTotal, w.threshold)) {
    await setNote(env, w.id, "Possible drop, not a real deal once re-checked with your filters");
    return spent;
  }

  await alertDrop(env, w.id, null, now, total, dropMessage(w, quote, total, usualTotal));
  return spent;
}

async function followUpNearby(env: Env, w: Watch, best: DatePrice, available: number, now: number) {
  if (!w.nearby) return;
  // Re-read, because the destination's follow-up may have just learned the luggage cost.
  const fresh = await env.DB.prepare("SELECT * FROM watches WHERE id = ?").bind(w.id).first<Watch>();
  if (!fresh) return;
  const deal = await findNearbyDeal(env, fresh, best.price, available, now);
  if (!deal) return;
  const { airport, quote, total, usual } = deal;
  const message = dropMessage({ ...fresh, destination: airport }, quote, total, usual, fresh.destination);
  await alertDrop(env, w.id, airport, now, total, message);
}

async function alertDrop(env: Env, id: number, airport: string | null, now: number, total: number, message: string) {
  // An alert that was muted never reached you, so it only blocks repeats while still muted.
  const muted = await mutedNow(env, id, total);
  const last = await env.DB.prepare(
    `SELECT MIN(price) AS price FROM alerts
     WHERE watch_id = ? AND at >= ? AND price IS NOT NULL AND muted <= ? AND airport IS ?`,
  )
    .bind(id, now - WINDOW, Number(muted), airport)
    .first<{ price: number | null }>();
  if (!isWorthRepeating(total, last?.price ?? null)) return;

  await queueMessage(env, id, now, total, message, muted, airport);
}

async function setNote(env: Env, id: number, note: string) {
  await env.DB.prepare("UPDATE watches SET note = ? WHERE id = ?").bind(note, id).run();
}

async function mutedNow(env: Env, id: number, price: number | null): Promise<boolean> {
  // Read now, because the check that led here can take a minute.
  const settings = await loadSettings(env);
  const watch = await env.DB.prepare("SELECT notify FROM watches WHERE id = ?").bind(id).first<{ notify: number }>();
  return isMuted(settings, watch?.notify ?? 0, price);
}

async function queueMessage(
  env: Env,
  id: number,
  now: number,
  price: number | null,
  message: string,
  muted: boolean,
  airport: string | null = null,
) {
  await env.DB.prepare("INSERT INTO alerts (watch_id, at, price, message, muted, airport) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, now, price, message, Number(muted), airport)
    .run();
}

async function recordFailure(env: Env, w: Watch, now: number, message: string) {
  const row = await env.DB.prepare(
    "UPDATE watches SET failures = failures + 1, error = ?, retry_at = ? WHERE id = ? RETURNING failures",
  )
    .bind(message.slice(0, 300), now + RETRY_AFTER, w.id)
    .first<{ failures: number }>();

  // Otherwise a broken monitor looks exactly like "no drops".
  if (row?.failures === FAILURES_BEFORE_WARNING) {
    const text = `⚠️ ${w.origin} → ${w.destination} could not be checked ${row.failures} times in a row.\n${message}`;
    await queueMessage(env, w.id, now, null, text, await mutedNow(env, w.id, null));
  }
}

/** Unsent messages stay queued through quiet hours and until Telegram accepts them. */
export async function deliverPending(env: Env, now: number): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.at, a.price, a.message, w.notify FROM alerts a JOIN watches w ON w.id = a.watch_id
     WHERE a.sent_at IS NULL AND a.muted = 0 AND a.at >= ? ORDER BY a.at LIMIT 5`,
  )
    .bind(now - GIVE_UP_AFTER)
    .all<{ id: number; at: number; price: number | null; message: string; notify: number }>();
  if (!results.length) return;

  const settings = await loadSettings(env);
  for (const alert of results) {
    if (isMuted(settings, alert.notify, alert.price)) {
      await env.DB.prepare("UPDATE alerts SET muted = 1 WHERE id = ?").bind(alert.id).run();
      continue;
    }
    if (isQuiet(settings, now)) continue;
    // Claim first, so overlapping runs cannot send a message twice.
    const claimed = await env.DB.prepare("UPDATE alerts SET sent_at = ? WHERE id = ? AND sent_at IS NULL")
      .bind(now, alert.id)
      .run();
    if (!claimed.meta.changes) continue;
    try {
      const message = withAge(alert.message, alert.price, alert.at, now);
      // A made-up price must not look like a deal someone could book.
      const fakePrices = Boolean(env.SERPAPI_URL) && alert.price !== null;
      await sendTelegram(env, fakePrices ? `🧪 DEMO, not a real price\n\n${message}` : message);
    } catch (error) {
      await env.DB.prepare("UPDATE alerts SET sent_at = NULL WHERE id = ?").bind(alert.id).run();
      console.error("Telegram delivery failed:", error instanceof Error ? error.message : error);
      return;
    }
  }
}

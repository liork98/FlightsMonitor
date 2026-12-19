import { HOUR, timeInIsrael } from "./time.ts";
import { InputError } from "./validation.ts";
import type { Env, NotificationSettings } from "./types.ts";

/** Messages older than this are no longer worth sending. Longer than any quiet period. */
export const GIVE_UP_AFTER = 48 * HOUR;

/** `price` is null for "could not check" warnings. */
export function isMuted(settings: NotificationSettings, notify: number, price: number | null): boolean {
  if (!settings.enabled || !notify) return true;
  return price === null ? !settings.problems : !settings.price_drops;
}

export function isQuiet(settings: NotificationSettings, now: number): boolean {
  if (!settings.quiet) return false;
  const { quiet_from: from, quiet_until: until } = settings;
  const time = timeInIsrael(now); // HH:MM, so it compares correctly as text.
  return from < until ? time >= from && time < until : time >= from || time < until; // May pass midnight.
}

/** A held or retried price can be out of date by the time it arrives. */
export function withAge(message: string, price: number | null, at: number, now: number): string {
  const hours = Math.round((now - at) / HOUR);
  if (price === null || hours < 1) return message;
  return `${message}\n\n⏰ Found ${hours} hour${hours > 1 ? "s" : ""} ago, so the price may have changed.`;
}

export async function loadSettings(env: Env): Promise<NotificationSettings> {
  const row = await env.DB.prepare(
    "SELECT enabled, price_drops, problems, quiet, quiet_from, quiet_until FROM notification_settings WHERE id = 1",
  ).first<NotificationSettings>();
  if (!row) throw new Error("Notification settings are missing. Run the database migrations.");
  return row;
}

const SWITCHES = ["enabled", "price_drops", "problems", "quiet"] as const;
const TIMES = ["quiet_from", "quiet_until"] as const;

export function parseSettings(body: Record<string, unknown>, current: NotificationSettings) {
  const changes: Partial<NotificationSettings> = {};
  for (const key of SWITCHES) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== "boolean") throw new InputError(`${key} must be true or false`);
    changes[key] = Number(value);
  }
  for (const key of TIMES) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      throw new InputError("Choose a valid time");
    }
    changes[key] = value;
  }
  const next = { ...current, ...changes };
  if (next.quiet_from === next.quiet_until) throw new InputError("Quiet hours must start and end at different times");
  return changes;
}

export async function updateSettings(env: Env, body: Record<string, unknown>): Promise<void> {
  const current = await loadSettings(env);
  const changes = parseSettings(body, current);
  const columns = Object.keys(changes); // Fixed keys from parseSettings, never from the request.
  if (!columns.length) return;

  const statements = [
    env.DB.prepare(
      `UPDATE notification_settings SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = 1`,
    ).bind(...Object.values(changes)),
  ];
  const turnedOn = (["enabled", "price_drops", "problems"] as const).some((key) => changes[key] && !current[key]);
  if (turnedOn) {
    statements.push(
      env.DB.prepare(`UPDATE watches SET ${START_FRESH}`),
      env.DB.prepare("UPDATE nearby_prices SET tried = 0 WHERE tried = 1"),
    );
  }
  await env.DB.batch(statements);
}

// After unmuting, a drop or failure that is still going on should be reported, not treated as already handled.
export const START_FRESH = `candidate_price = NULL, candidate_at = NULL,
  failures = CASE WHEN failures >= 3 THEN 0 ELSE failures END`;

// The numbers on the dashboard, worked out from what the server already sends.
import { summarize } from "./deal.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const HOURS_PER_MONTH = 31 * 24;

export function duration(milliseconds) {
  if (milliseconds < HOUR) return `${Math.max(1, Math.round(milliseconds / MINUTE))} min`;
  if (milliseconds < 48 * HOUR) return `${Math.round(milliseconds / HOUR)}h`;
  return `${Math.round(milliseconds / DAY)} days`;
}

export const timeAgo = (time, now) => (now - time < MINUTE ? "just now" : `${duration(now - time)} ago`);

/** When the watch is next searched. null when paused. */
export function nextCheck(watch, intervalHours, now) {
  if (!watch.active) return null;
  const due = watch.checked_at === null ? now : watch.checked_at + intervalHours * HOUR;
  return Math.max(now, due, watch.retry_at ?? 0);
}

export const untilText = (time, now) => (time - now < MINUTE ? "soon" : `in ${duration(time - now)}`);

export function tripFacts(watch, now) {
  const latest = watch.history.at(-1);
  if (!latest) return { nights: null, daysAway: null };
  return {
    nights: latest.return_date ? Math.round((Date.parse(latest.return_date) - Date.parse(latest.depart)) / DAY) : null,
    daysAway: Math.max(0, Math.ceil((Date.parse(latest.depart) - now) / DAY)),
  };
}

export function priceStats(watch) {
  const { price, usual } = summarize(watch);
  const extras = (watch.carry_on || watch.checked_bag) && watch.extras !== null ? watch.extras : 0;
  const [previous, latest] = watch.history.length > 1 ? watch.history.slice(-2) : [];
  return {
    usual,
    lowest: watch.history.length ? Math.min(price, ...watch.history.map((point) => point.price + extras)) : null,
    // The same comparison the server makes before it sends an alert.
    alertAt: usual === null ? null : Math.floor((usual * (100 - watch.threshold)) / 100),
    change: latest ? latest.price - previous.price : null,
  };
}

export function overview(watches, intervalHours, now) {
  const active = watches.filter((watch) => watch.active);
  const summaries = active.map((watch) => ({ watch, ...summarize(watch) }));

  const deals = summaries.filter(({ status, alternative }) => status.tone === "deal" || alternative?.isDrop);
  let best = null;
  for (const { watch, price, usual } of summaries) {
    if (price === null || usual === null || price >= usual) continue;
    if (!best || usual - price > best.saving) best = { watch, saving: usual - price };
  }

  let next = null;
  for (const watch of active) {
    const at = nextCheck(watch, intervalHours, now);
    if (!next || at < next.at) next = { watch, at };
  }

  return { active: active.length, paused: watches.length - active.length, deals, best, next };
}

/** The most recent checks across all flights, newest first. */
export function latestChecks(watches, limit = 5) {
  return watches
    .flatMap((watch) => {
      const extras = (watch.carry_on || watch.checked_bag) && watch.extras !== null ? watch.extras : 0;
      return watch.history.map((point, i) => ({
        watch,
        at: point.at,
        price: point.price + extras,
        estimated: extras > 0,
        change: i ? point.price - watch.history[i - 1].price : null,
      }));
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

export function searchUsage({ searchesLeft, searchesPerRound, intervalHours }) {
  const perMonth = Math.round((searchesPerRound * HOURS_PER_MONTH) / intervalHours);
  return { left: searchesLeft, total: Math.max(250, searchesLeft ?? 0), perMonth };
}

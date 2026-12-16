import * as auth from "./auth.ts";
import { checkInterval, MAX_SEARCHES_PER_ROUND, scanCost } from "./budget.ts";
import { checkNextDue, checkWatch, claim, deliverPending } from "./checker.ts";
import { usualPrice, WINDOW } from "./rules.ts";
import { searchesLeft } from "./serpapi.ts";
import { sendTelegram } from "./telegram.ts";
import { DAY, HOUR } from "./time.ts";
import type { Env, Watch } from "./types.ts";
import { InputError, parseThreshold, parseWatch } from "./validation.ts";

const HISTORY_SHOWN = 60 * DAY;

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
}

const fail = (error: string, status: number) => json({ error }, status);

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("Invalid request");
  return body as Record<string, unknown>;
}

async function login(request: Request, env: Env, url: URL, now: number) {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!(await auth.allowLoginAttempt(env, ip, now))) return fail("Too many attempts. Try again in 15 minutes.", 429);
  const { password } = await readBody(request);
  if (typeof password !== "string" || !(await auth.passwordMatches(env, password))) {
    return fail("Wrong password", 401);
  }
  await auth.forgetLoginAttempts(env, ip);
  return json({ ok: true }, 200, { "set-cookie": await auth.sessionCookie(env, url, now) });
}

async function dashboard(env: Env, now: number) {
  const [watchRows, priceRows, alertRows] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM watches ORDER BY created_at DESC"),
    env.DB.prepare("SELECT watch_id, at, price, depart, return_date FROM prices WHERE at >= ? ORDER BY at").bind(
      now - HISTORY_SHOWN,
    ),
    env.DB.prepare("SELECT id, at, message, sent_at FROM alerts ORDER BY at DESC LIMIT 20"),
  ]);
  const watches = watchRows!.results as Watch[];
  const prices = priceRows!.results as { watch_id: number; at: number; price: number }[];

  const searchesPerRound = watches.filter((w) => w.active).reduce((sum, w) => sum + scanCost(w), 0);
  let left: number | null = null;
  try {
    left = await searchesLeft(env);
  } catch {
    // Shown as "not connected" in the page.
  }

  return json({
    watches: watches.map(({ verified_json, ...watch }) => {
      const history = prices.filter((p) => p.watch_id === watch.id);
      const earlier = history.slice(0, -1).filter((p) => p.at >= now - WINDOW);
      return {
        ...watch,
        history,
        usual: usualPrice(earlier.map((p) => p.price)),
        verified: verified_json ? JSON.parse(verified_json) : null,
      };
    }),
    alerts: alertRows!.results,
    intervalHours: checkInterval(searchesPerRound) / HOUR,
    searchesLeft: left,
    telegramReady: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
  });
}

async function hasRoomFor(env: Env, cost: number): Promise<boolean> {
  const { results } = await env.DB.prepare(
    "SELECT round_trip, min_nights, max_nights FROM watches WHERE active = 1",
  ).all<Watch>();
  return results.reduce((sum, w) => sum + scanCost(w), cost) <= MAX_SEARCHES_PER_ROUND;
}

const NO_ROOM = "The free search plan is full. Pause a flight, or use a narrower range of nights.";

async function createWatch(request: Request, env: Env, now: number) {
  const watch = parseWatch(await readBody(request), now);
  if (!(await hasRoomFor(env, scanCost(watch)))) return fail(NO_ROOM, 409);

  const columns = Object.keys(watch); // Fixed keys from parseWatch, never from the request.
  const row = await env.DB.prepare(
    `INSERT INTO watches (${columns.join(", ")}, created_at)
     VALUES (${columns.map(() => "?").join(", ")}, ?) RETURNING id`,
  )
    .bind(...Object.values(watch), now)
    .first<{ id: number }>();
  return json({ id: row!.id }, 201);
}

async function updateWatch(request: Request, env: Env, watch: Watch) {
  const body = await readBody(request);
  const threshold = body.threshold === undefined ? watch.threshold : parseThreshold(body.threshold);
  const active = typeof body.active === "boolean" ? Number(body.active) : watch.active;
  if (active && !watch.active && !(await hasRoomFor(env, scanCost(watch)))) return fail(NO_ROOM, 409);

  await env.DB.prepare("UPDATE watches SET threshold = ?, active = ?, retry_at = 0 WHERE id = ?")
    .bind(threshold, active, watch.id)
    .run();
  return json({ ok: true });
}

async function api(request: Request, env: Env, url: URL): Promise<Response> {
  const now = Date.now();
  const route = `${request.method} ${url.pathname}`;

  if (!auth.authConfigured(env)) {
    return fail("Setup is incomplete: set APP_PASSWORD (12+ characters) and SESSION_SECRET (32+).", 503);
  }
  // Together with SameSite=Strict, this blocks requests forged by other sites.
  if (request.method !== "GET" && request.headers.get("content-type") !== "application/json") {
    return fail("Expected JSON", 415);
  }

  if (route === "POST /api/login") return login(request, env, url, now);
  if (route === "POST /api/logout") return json({ ok: true }, 200, { "set-cookie": auth.clearedCookie });
  if (!(await auth.isLoggedIn(env, request, now))) return fail("Please log in", 401);

  if (route === "GET /api/dashboard") return dashboard(env, now);
  if (route === "POST /api/watches") return createWatch(request, env, now);
  if (route === "POST /api/test-telegram") {
    try {
      await sendTelegram(env, "✅ Flights Monitor is connected. Price drops will arrive here.");
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Telegram failed", 502);
    }
    return json({ ok: true });
  }

  const match = /^\/api\/watches\/(\d+)(\/check)?$/.exec(url.pathname);
  if (!match) return fail("Not found", 404);
  const id = Number(match[1]);
  const watch = await env.DB.prepare("SELECT * FROM watches WHERE id = ?").bind(id).first<Watch>();
  if (!watch) return fail("Flight not found", 404);

  if (match[2]) {
    if (request.method !== "POST") return fail("Not found", 404);
    if (!(await claim(env, id, now))) return fail("Just checked. Try again in 3 minutes.", 429);
    await checkWatch(env, watch, now);
    await deliverPending(env, now);
    return json({ ok: true });
  }
  if (request.method === "PATCH") return updateWatch(request, env, watch);
  if (request.method === "DELETE") {
    await env.DB.prepare("DELETE FROM watches WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }
  return fail("Not found", 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (error) {
      if (error instanceof InputError) return fail(error.message, 400);
      console.error(error);
      return fail("Something went wrong", 500);
    }
  },

  async scheduled(_controller, env) {
    const now = Date.now();
    await checkNextDue(env, now);
    await deliverPending(env, now);
  },
} satisfies ExportedHandler<Env>;

import { DAY, MINUTE } from "./time.ts";
import type { Env } from "./types.ts";

const SESSION_LENGTH = 90 * DAY;
const ATTEMPT_WINDOW = 15 * MINUTE;
const MAX_ATTEMPTS = 8;
const encoder = new TextEncoder();

async function sign(env: Env, value: string): Promise<string> {
  // The password is part of the key, so changing it signs every device out.
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`${env.SESSION_SECRET}:${env.APP_PASSWORD}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export function authConfigured(env: Env): boolean {
  return (env.APP_PASSWORD?.length ?? 0) >= 12 && (env.SESSION_SECRET?.length ?? 0) >= 32;
}

export async function passwordMatches(env: Env, given: string): Promise<boolean> {
  // Comparing signatures hides the password's length.
  return sameString(await sign(env, `password:${given}`), await sign(env, `password:${env.APP_PASSWORD}`));
}

export async function sessionCookie(env: Env, url: URL, now: number): Promise<string> {
  const expires = String(now + SESSION_LENGTH);
  const secure = url.protocol === "https:" ? "; Secure" : "";
  const value = `${expires}.${await sign(env, expires)}`;
  return `session=${value}; Path=/; Max-Age=${SESSION_LENGTH / 1000}; HttpOnly; SameSite=Strict${secure}`;
}

export const clearedCookie = "session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict";

export async function isLoggedIn(env: Env, request: Request, now: number): Promise<boolean> {
  const match = /(?:^|;\s*)session=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(request.headers.get("cookie") ?? "");
  if (!match || Number(match[1]) < now) return false;
  return sameString(match[2]!, await sign(env, match[1]!));
}

/**
 * Who a login attempt is counted against. An IPv6 connection usually has a whole /64 of addresses,
 * so counting single addresses would allow unlimited guesses.
 */
export function clientKey(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip; // IPv4, also when written inside IPv6.
  const [head = "", tail = ""] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(":")}::/64`;
}

/** Records the attempt and checks the limit in one statement, so parallel guesses cannot slip through. */
export async function allowLoginAttempt(env: Env, ip: string, now: number): Promise<boolean> {
  await env.DB.prepare("DELETE FROM login_attempts WHERE at < ?").bind(now - ATTEMPT_WINDOW).run();
  const result = await env.DB.prepare(
    `INSERT INTO login_attempts (ip, at)
     SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM login_attempts WHERE ip = ?1) < ?3`,
  )
    .bind(ip, now, MAX_ATTEMPTS)
    .run();
  return result.meta.changes === 1;
}

export async function forgetLoginAttempts(env: Env, ip: string) {
  await env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
}

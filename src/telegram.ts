import type { Env, Quote, WatchInput } from "./types.ts";

export async function sendTelegram(env: Env, text: string): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) throw new Error("Telegram is not configured");
  const base = env.TELEGRAM_URL || "https://api.telegram.org";
  const response = await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const body = await response.json<{ description?: string }>().catch(() => null);
    throw new Error(`Telegram ${response.status}: ${body?.description ?? "unexpected response"}`);
  }
}

const shekels = (value: number) => `₪${Math.round(value).toLocaleString("en-US")}`;

export function dropMessage(w: WatchInput, quote: Quote, total: number, usual: number, insteadOf?: string): string {
  const bags = [w.carry_on && "carry-on", w.checked_bag && "checked bag"].filter(Boolean).join(" + ");
  const stops = quote.stops === 0 ? "nonstop" : `${quote.stops} stop${quote.stops > 1 ? "s" : ""}`;
  return [
    `✈️ Price drop: ${w.origin} ${w.round_trip ? "⇄" : "→"} ${w.destination}`,
    "",
    `${shekels(total)}, ${Math.round((1 - total / usual) * 100)}% below the usual ${shekels(usual)}`,
    ...(insteadOf ? [`🧭 Nearby airport instead of ${insteadOf}. Getting from there is not included.`] : []),
    quote.returnDate ? `${quote.depart} to ${quote.returnDate}` : quote.depart,
    `${quote.airline}, ${stops}${w.round_trip ? " outbound" : ""}`,
    `Total for ${w.adults} adult${w.adults > 1 ? "s" : ""}${bags ? `, including ${bags}` : ", luggage not included"}`,
    "",
    quote.link,
    "Prices move fast. Check the final price and luggage rules before paying.",
  ].join("\n");
}

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_PASSWORD: string;
  SESSION_SECRET: string;
  SERPAPI_KEY: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_CHAT_ID: string;
  SERPAPI_URL?: string;
  TELEGRAM_URL?: string;
}

export interface WatchInput {
  origin: string;
  destination: string;
  round_trip: number;
  /** Range of departure dates, YYYY-MM-DD. */
  earliest: string;
  latest: string;
  min_nights: number;
  max_nights: number;
  /** Per direction. null means any. */
  max_stops: number | null;
  adults: number;
  /** One per passenger when set. */
  carry_on: number;
  checked_bag: number;
  threshold: number;
  /** Comma-separated airports near the destination, empty when off. */
  nearby: string;
}

export interface NotificationSettings {
  enabled: number;
  price_drops: number;
  problems: number;
  quiet: number;
  /** HH:MM, Israel time. */
  quiet_from: string;
  quiet_until: string;
}

export interface Watch extends WatchInput {
  id: number;
  active: number;
  notify: number;
  created_at: number;
  checked_at: number | null;
  locked_until: number;
  retry_at: number;
  failures: number;
  error: string | null;
  nearby_error: string | null;
  note: string | null;
  /** Luggage-inclusive price minus calendar price, from the last routine verification. */
  extras: number | null;
  extras_at: number | null;
  candidate_price: number | null;
  candidate_at: number | null;
  verified_json: string | null;
}

export interface NearbyPrice {
  id: number;
  watch_id: number;
  airport: string;
  at: number;
  price: number;
  depart: string;
  return_date: string | null;
  tried: number;
}

export interface DatePrice {
  price: number;
  depart: string;
  returnDate: string | null;
}

export interface Quote extends DatePrice {
  /** null when luggage is required and its price could not be determined. */
  total: number | null;
  airline: string;
  stops: number;
  link: string;
}

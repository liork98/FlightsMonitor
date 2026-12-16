// Fake SerpApi and Telegram for trying the app without accounts or searches.
// Change the price: curl "localhost:8799/control?price=700&bag=100&left=250"
import { createServer } from "node:http";

const state = { price: 1000, bag: 150, left: 250, stops: 0, telegramDown: 0 };
const searches = [];
const sent = [];

const addDays = (date, days) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10);

function flights(params) {
  const base = { search_metadata: { status: "Success", google_flights_url: "https://www.google.com/travel/flights" } };
  if (params.engine === "google_flights_calendar") {
    const prices = [];
    const nights = Number(params.round_trip_days ?? 0);
    for (let day = params.date_range_start, i = 0; day <= params.date_range_end; day = addDays(day, 1), i++) {
      prices.push({
        outbound_date: day,
        ...(params.type === "1" && { return_date: addDays(day, nights) }),
        price: state.price + (i === 2 ? 0 : 120),
      });
    }
    return { ...base, prices };
  }
  if (params.booking_token) {
    return {
      ...base,
      booking_options: [
        { together: { price: state.price, baggage_prices: ["1 free carry-on", `1st checked bag: ${state.bag}`] } },
      ],
    };
  }
  const segments = Array.from({ length: state.stops + 1 }, () => ({ airline: "Demo Air" }));
  const token = params.departure_token || params.type === "2" ? { booking_token: "book" } : { departure_token: "return" };
  return { ...base, best_flights: [{ price: state.price, flights: segments, ...token }] };
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const params = Object.fromEntries(url.searchParams);
  const reply = (body, status = 200) =>
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

  if (url.pathname === "/control") {
    for (const [key, value] of Object.entries(params)) if (key in state) state[key] = Number(value);
    return reply({ ...state, searches, sent });
  }
  if (url.pathname === "/account.json") return reply({ total_searches_left: state.left });
  if (url.pathname === "/search.json") {
    searches.push({ ...params, api_key: undefined });
    state.left--;
    return reply(flights(params));
  }
  if (url.pathname.endsWith("/sendMessage")) {
    if (state.telegramDown) return reply({ description: "Simulated outage" }, 500);
    let body = "";
    for await (const chunk of request) body += chunk;
    const { text } = JSON.parse(body);
    sent.push(text);
    console.log(`--- Telegram ---\n${text}\n`);
    return reply({ ok: true });
  }
  reply({ error: "Not found" }, 404);
}).listen(8799, "127.0.0.1", () => console.log("Fake SerpApi and Telegram on http://localhost:8799"));

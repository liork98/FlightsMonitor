# FlightsMonitor

A private website for your Mac and phone that watches flight prices and sends a Telegram message when a price
suddenly drops.

You choose the route, a period to leave in, the number of nights, connections, passengers and luggage.
Prices are in ILS, as sold in Israel. They come from Google Flights through [SerpApi](https://serpapi.com)'s free plan.

## Setup (about 20 minutes, once)

Run the commands from this folder.

### 1. SerpApi (prices)

Create a free account at https://serpapi.com and copy the API key from the dashboard.

### 2. Telegram (alerts)

1. In Telegram, open **@BotFather**, send `/newbot` and follow the questions. Copy the token.
2. Open your new bot and send it `hi`. A bot cannot message you before you message it.
3. In a browser open `https://api.telegram.org/bot<TOKEN>/getUpdates`. Copy the number at `"chat":{"id":...`.

### 3. Cloudflare (hosting)

Create a free account at https://dash.cloudflare.com/sign-up, then:

```sh
npm install
npx wrangler login
npx wrangler d1 create flights-monitor   # answer "no" if it offers to edit the config
```

Put the printed `database_id` into `wrangler.jsonc` in place of the zeros, then:

```sh
npm run db:remote
npm run deploy      # prints your website address
```

### 4. Secrets

Each command asks for the value, so it is not saved in your shell history.
Never paste these values into code, chats or Git.

```sh
npx wrangler secret put APP_PASSWORD         # your website password, 12+ characters
openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET
npx wrangler secret put SERPAPI_KEY
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

### 5. Use it

Open the address, log in and tap **Send test to Telegram**.

- iPhone: Safari > Share > **Add to Home Screen**
- Android: Chrome > menu > **Add to Home screen**
- Mac: Safari > File > **Add to Dock**

## How alerts work

1. Each scan asks for the cheapest dates in your period, using one search per trip length.
2. "Usual" is the median of the previous 7 days. At least 3 earlier checks are needed before any alert.
3. When the price is at least 15% (adjustable) below usual, the flight is searched again live, with your connection
   and luggage filters. You are alerted only if it is still a drop with luggage included.
4. The same deal is not repeated for a week, unless it gets at least 5% cheaper.
5. If a flight cannot be checked 3 times in a row, you get a warning.

## Reading the dashboard

- **Top:** flights watched, deals now, the best saving against usual, and the next check.
- **Each flight:** the price with bags, the change since the last check, and the trend, where gray is the usual price.
  **Alert below** is the price, with bags, that would trigger a Telegram message. `~` means the bag fee is estimated.
- **Side (below on a phone):** recent alerts, the latest checks and the free searches left.

## Nearby airports

Choose **Nearby airports** when adding a flight, or inside any flight's card, then a distance and up to 5 airports.
Other cities and countries count.

- It costs one extra search per check for all of them together, so checks are a bit less frequent.
- They are priced on the destination's cheapest dates, not across the whole period.
- You get an alert when one of them drops against its own usual price and is cheaper than the destination.
  One that is simply always cheaper is shown on the card, without an alert.
- Getting from that airport to your destination is not included. Their usual bag cost is taken from the destination.
- Countries that Israelis can't enter, and Ercan airport, are not suggested. The list is in
  `public/airport-nearby.js` and may go out of date.

## Managing notifications

Tap 🔔, then **Manage**:

- **Telegram alerts:** turns everything on or off. Flights are still checked.
- **Price drops / Problems:** choose which kinds of message you get.
- **Quiet hours:** in Israel time. Alerts found then are sent when they end, saying how old the price is.
- **Per flight:** mute a flight, or change how big a drop must be.

Muted alerts appear in History but are never sent later. When you unmute, a drop that is still on is reported at the
next check. A test message is always sent, whatever the settings.

## The free plan

SerpApi gives 250 searches a month. About 180 go to scans and the rest to luggage lookups and confirming drops.
The app spaces the checks automatically:

| What you watch | Searches per round | Checked every | Alerts can start after |
|---|---|---|---|
| One route, 7 nights | 1 | 6 hours | 1 day |
| One route, 5-7 nights | 3 | 13 hours | 2 days |
| Two routes, 5-7 nights | 6 | 25 hours | 4 days |
| Three routes, 5-7 nights | 9 | 38 hours | 5 days |

The most is 11 searches per round. **Check now** also uses searches.

## Limitations

- Short-lived deals can come and go between two checks.
- Luggage is priced only for the flight that is cheapest before luggage, so another airline that includes bags could
  occasionally be cheaper overall.
- SerpApi gives luggage fees as text. If the text is unclear, there is no alert and the site shows why.
  The fees are estimates, so check before paying.
- A departure period can be up to 62 days.
- The search over the whole period covers one airport. Nearby airports are compared on its cheapest dates.
- Airport search is in English.

## Development

```sh
npm install
cp .dev.vars.example .dev.vars   # for fake prices: put any text in the empty values, uncomment the two URLs
npm run db:local
npm run mock                     # in one terminal
npm run dev                      # in another, then open http://localhost:8787
```

- Get real Telegram messages from the local site: `npm run telegram`, in a normal Terminal window.
  Scheduled checks don't run locally, so use **Check** on a flight.
- Change the fake price: `curl "127.0.0.1:8799/control?price=700"`
- Run the scheduled job: `curl "localhost:8787/__scheduled"`
- Airport names and flags: `public/airports.js`, search data: `public/airport-details.js`, coordinates: `public/airport-locations.js`, all from the public-domain [OurAirports](https://ourairports.com/data/) list
- Tests: `npm test` and `npm run typecheck`

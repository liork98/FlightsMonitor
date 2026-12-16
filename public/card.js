import { priceChart } from "./chart.js";
import { summarize } from "./deal.js";
import { dateRange, el, money, shortDateTime } from "./dom.js";
import { nextCheck, priceStats, timeAgo, tripFacts, untilText } from "./insights.js";
import { place } from "./places.js";
import { sparkline } from "./sparkline.js";

const CONNECTIONS = ["Nonstop", "Up to 1 stop", "Up to 2 stops"];

function endpoint(code) {
  const { flag, city, country } = place(code);
  return el("span", { className: "place", title: country },
    el("span", { className: "flag", ariaHidden: "true" }, flag),
    el("span", { className: "city" }, city),
  );
}

function fact(emoji, text) {
  return el("li", {}, el("span", { ariaHidden: "true" }, emoji), text);
}

function nightsText(watch) {
  if (watch.min_nights !== watch.max_nights) return `${watch.min_nights}–${watch.max_nights} nights`;
  return watch.min_nights === 1 ? "1 night" : `${watch.min_nights} nights`;
}

function googleFlightsLink(watch, option) {
  const back = option.return_date ? ` through ${option.return_date}` : " one way";
  const query = `Flights to ${option.airport} from ${watch.origin} on ${option.depart}${back}`;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q: query, curr: "ILS", hl: "en" })}`;
}

function nearbySection(watch, edit) {
  const sorted = [...watch.nearby].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  const rows = sorted.map((option) => {
    const { flag, city } = place(option.airport);
    const name = el("span", {}, `${flag} ${city} `, el("small", {}, option.airport));
    return option.price === null
      ? el("div", { className: "nearby-row" }, name,
          el("span", { className: "muted" }, watch.history.length ? "No price" : "Not checked yet"))
      : el("a", { className: "nearby-row", href: googleFlightsLink(watch, option), target: "_blank", rel: "noopener noreferrer" },
          name, el("strong", {}, `${money(option.price)} ↗`));
  });

  const button = el("button", { className: "nearby-edit" },
    el("span", {}, "🧭 Nearby airports"),
    el("span", { className: "muted" }, watch.nearby.length ? "Edit ›" : "Off ›"),
  );
  button.onclick = edit;

  return el("div", { className: "nearby" },
    button,
    ...rows,
    watch.nearby_error && el("p", { className: "message problem" }, `⚠️ ${watch.nearby_error}`),
    rows.length > 0 && el("p", { className: "hint" }, "Same dates, before bags. Getting from there isn't included."),
  );
}

function alternativeLine(alternative) {
  if (!alternative) return null;
  const { airport, price, estimated, saving, isDrop } = alternative;
  const { flag, city } = place(airport);
  return el("span", { className: `alternative${isDrop ? " deal" : ""}` },
    el("span", {}, `${isDrop ? "🔥" : "💡"} Fly to ${flag} ${city} ${estimated ? "~" : ""}${money(price)}`),
    el("span", {}, `save ${money(saving)}`),
  );
}

function details(watch, actions, editNearby) {
  const { verified } = watch;
  return [
    watch.error && el("p", { className: "message problem" }, `⚠️ ${watch.error}`),
    watch.note && el("p", { className: "message" }, `💬 ${watch.note}`),

    el("ul", { className: "facts" },
      fact("🛫", `Leave ${dateRange(watch.earliest, watch.latest)}`),
      fact("🔔", watch.notify ? `Alert at ${watch.threshold}% off` : "Muted"),
    ),

    nearbySection(watch, editNearby),

    watch.history.length > 1 && el("p", { className: "chart-title" }, "Price history, before bags"),
    watch.history.length > 1 && priceChart(watch.history),

    verified && /^https:\/\//.test(verified.link) &&
      el("a", { className: "book", href: verified.link, target: "_blank", rel: "noopener noreferrer" },
        "Open in Google Flights ↗",
        el("small", {}, `${verified.airline} · seen ${shortDateTime(verified.at)}`),
      ),

    el("div", { className: "actions" }, ...actions),
  ];
}

function stat(label, value, className = "") {
  return el("span", { className: "stat" },
    el("span", { className: `stat-label ${className}` }, label),
    el("span", { className: "stat-value" }, value === null ? "—" : money(value)),
  );
}

function changeText(change) {
  if (change === null) return null;
  if (!change) return el("span", {}, "No change since last check");
  return el("span", { className: change < 0 ? "down" : "" },
    `${change < 0 ? "↓" : "↑"} ${money(Math.abs(change))} since last check`);
}

function filterTags(watch) {
  const tag = (text) => el("span", { className: "tag" }, text);
  return el("span", { className: "tags" },
    watch.round_trip ? tag(`🌙 ${nightsText(watch)}`) : tag("➡️ One way"),
    tag(`🔀 ${watch.max_stops === null ? "Any stops" : CONNECTIONS[watch.max_stops]}`),
    tag(`👤 ${watch.adults}`),
    watch.carry_on && tag("🎒 Carry-on"),
    watch.checked_bag && tag("🧳 Suitcase"),
    watch.nearby.length && tag(`🧭 +${watch.nearby.length} nearby`),
    !watch.notify && tag("🔕 Muted"),
  );
}

function tripText(watch, now) {
  const latest = watch.history.at(-1);
  if (!latest) return `🗓️ Leave ${dateRange(watch.earliest, watch.latest)}`;
  const { nights, daysAway } = tripFacts(watch, now);
  return [
    `🗓️ ${dateRange(latest.depart, latest.return_date)}`,
    nights && `${nights} night${nights > 1 ? "s" : ""}`,
    `in ${daysAway} day${daysAway === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
}

function checkedText(watch, intervalHours, now) {
  const next = nextCheck(watch, intervalHours, now);
  return [
    watch.checked_at ? `Checked ${timeAgo(watch.checked_at, now)}` : "Not checked yet",
    next === null ? "paused" : `next ${untilText(next, now)}`,
  ].join(" · ");
}

export function watchCard(watch, { open, onToggle, actions, editNearby, intervalHours, now }) {
  const { price, caption, estimated, alternative, status } = summarize(watch);
  const { usual, lowest, alertAt, change } = priceStats(watch);

  const underPrice = [
    caption && el("span", {}, caption),
    price !== null && watch.adults > 1 && el("span", {}, `${money(price / watch.adults)} each`),
    changeText(change),
  ].filter(Boolean);

  const summary = el("summary", {},
    el("span", { className: "route" },
      endpoint(watch.origin),
      el("span", { className: "arrow" }, watch.round_trip ? "⇄" : "→"),
      endpoint(watch.destination),
    ),
    el("span", { className: "row" },
      el("span", { className: "price", title: estimated ? "Bag fee is estimated" : "" },
        price === null ? "—" : `${estimated ? "~" : ""}${money(price)}`),
      el("span", { className: `status ${status.tone}` }, `${status.emoji} ${status.text}`),
    ),
    underPrice.length && el("span", { className: "under-price" }, ...underPrice),
    // The details have the full chart, so this one hides when the card is open.
    watch.history.length > 1 && sparkline(watch.history, watch.usual),
    watch.history.length && el("span", { className: "stats" },
      stat("Usual", usual, usual !== null && watch.history.length > 1 ? "line-key" : ""),
      stat("Lowest seen", lowest),
      stat("Alert below", watch.notify ? alertAt : null),
    ),
    el("span", { className: "trip" }, tripText(watch, now)),
    filterTags(watch),
    alternativeLine(alternative),
    el("span", { className: "row subline" },
      el("span", {}, checkedText(watch, intervalHours, now)),
      el("span", { className: "chevron", ariaHidden: "true" }),
    ),
  );

  const card = el("details", { className: `watch ${status.tone}`, open },
    summary,
    el("div", { className: "more" }, ...details(watch, actions, editNearby).filter(Boolean)),
  );
  card.ontoggle = () => onToggle(card.open);
  return card;
}

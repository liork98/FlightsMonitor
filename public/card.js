import { priceChart } from "./chart.js";
import { summarize } from "./deal.js";
import { dateRange, el, money, shortDateTime } from "./dom.js";
import { place } from "./places.js";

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

function details(watch, usual, actions) {
  const { verified } = watch;
  return [
    watch.error && el("p", { className: "message problem" }, `⚠️ ${watch.error}`),
    watch.note && el("p", { className: "message" }, `💬 ${watch.note}`),

    el("ul", { className: "facts" },
      fact("🛫", dateRange(watch.earliest, watch.latest)),
      fact("🌙", watch.round_trip ? nightsText(watch) : "One way"),
      fact("🔀", watch.max_stops === null ? "Any stops" : CONNECTIONS[watch.max_stops]),
      fact("👤", `${watch.adults} adult${watch.adults > 1 ? "s" : ""}`),
      watch.carry_on && fact("🎒", "Carry-on"),
      watch.checked_bag && fact("🧳", "Checked bag"),
      watch.notify ? fact("🔔", `At ${watch.threshold}% off`) : fact("🔕", "Muted"),
      usual && fact("⚖️", `Usually ${money(usual)}`),
    ),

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

export function watchCard(watch, { open, onToggle, actions }) {
  const { price, usual, caption, estimated, status } = summarize(watch);
  const latest = watch.history.at(-1);

  const when = latest
    ? dateRange(latest.depart, latest.return_date)
    : dateRange(watch.earliest, watch.latest);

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
    el("span", { className: "row subline" },
      el("span", {}, `🗓️ ${when}`, caption && ` · ${caption}`,
        !watch.notify && el("span", { title: "Notifications muted" }, " · 🔕")),
      el("span", { className: "chevron", ariaHidden: "true" }),
    ),
  );

  const card = el("details", { className: `watch ${status.tone}`, open },
    summary,
    el("div", { className: "more" }, ...details(watch, usual, actions)),
  );
  card.ontoggle = () => onToggle(card.open);
  return card;
}

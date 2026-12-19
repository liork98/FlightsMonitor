import { summarize } from "./deal.js";
import { el, money } from "./dom.js";
import { latestChecks, overview, searchUsage, timeAgo, untilText } from "./insights.js";
import { readableTitle, statusText } from "./notifications.js";
import { place } from "./places.js";

const cityOf = (watch) => `${place(watch.destination).flag} ${place(watch.destination).city}`;

function tile(emoji, label, value, detail, tone = "") {
  return el("div", { className: `tile ${tone}` },
    el("span", { className: "tile-label" }, `${emoji} ${label}`),
    el("strong", {}, value),
    el("span", { className: "tile-detail" }, detail),
  );
}

function tiles(data, now) {
  const { active, paused, deals, best, next } = overview(data.watches, data.intervalHours, now);
  return [
    tile("✈️", "Watching", String(active), paused ? `${paused} paused` : active === 1 ? "flight" : "flights"),
    tile("🔥", "Deals now", String(deals.length),
      deals.length ? deals.map(({ watch }) => cityOf(watch)).join(", ") : "None right now",
      deals.length ? "deal" : ""),
    tile("💰", "Best saving", best ? money(best.saving) : "—", best ? `${cityOf(best.watch)}, vs usual` : "Nothing below usual"),
    tile("⏱️", "Next check", next ? untilText(next.at, now) : "—", next ? cityOf(next.watch) : "Nothing to check"),
  ];
}

function panel(title, ...content) {
  return el("section", { className: "panel" }, el("h3", {}, title), ...content);
}

function checksPanel(watches, now) {
  const rows = latestChecks(watches).map(({ watch, at, price, estimated, change }) => {
    // Only the newest check of a flight can have a confirmed price.
    const current = at === watch.history.at(-1).at ? summarize(watch) : { price, estimated };
    const trend = change === null ? "First" : !change ? "Same" : `${change < 0 ? "↓" : "↑"} ${money(Math.abs(change))}`;
    return el("li", {},
      el("span", { className: "feed-main" }, cityOf(watch), el("small", {}, timeAgo(at, now))),
      el("span", { className: "feed-side" },
        `${current.estimated ? "~" : ""}${money(current.price)}`,
        el("small", { className: change < 0 ? "down" : "" }, trend),
      ),
    );
  });
  return panel("📊 Latest checks",
    rows.length ? el("ul", { className: "feed" }, ...rows) : el("p", { className: "hint" }, "No checks yet."));
}

function alertsPanel({ alerts, notifications, fakeTelegram }, openHistory, now) {
  const rows = alerts.slice(0, 3).map((alert) => {
    const [title, summary] = alert.message.split("\n").filter(Boolean);
    return el("li", {},
      el("span", { className: "feed-main" },
        el("strong", {}, readableTitle(title)),
        el("span", {}, summary),
        el("small", {}, `${statusText(alert.status, notifications, fakeTelegram)} · ${timeAgo(alert.at, now)}`),
      ),
    );
  });
  const all = el("button", { className: "link", onclick: openHistory }, "See all alerts");
  return panel("🔔 Recent alerts",
    rows.length ? el("ul", { className: "feed" }, ...rows) : el("p", { className: "hint" }, "No alerts yet."),
    rows.length && all);
}

function usagePanel(data) {
  const { left, total, perMonth } = searchUsage(data);
  if (left === null) return panel("🔎 Free searches", el("p", { className: "hint" }, "Not connected."));
  const bar = el("progress", { max: total, value: left });
  bar.setAttribute("aria-label", "Searches left this month");
  return panel("🔎 Free searches",
    el("p", { className: "usage" }, el("strong", {}, String(left)), ` of ${total} left this month`),
    bar,
    el("p", { className: "hint" },
      perMonth ? `Routine checks use about ${perMonth} a month, every ${data.intervalHours} hours per flight.` : "Nothing is being checked."),
  );
}

export function renderOverview(data, openHistory, now = Date.now()) {
  const hasFlights = data.watches.length > 0;
  document.querySelector("#overview").hidden = !hasFlights;
  document.querySelector("#sidebar").hidden = !hasFlights;
  document.querySelector("#dashboard").classList.toggle("no-flights", !hasFlights);
  if (!hasFlights) return;

  document.querySelector("#overview").replaceChildren(...tiles(data, now));
  document.querySelector("#sidebar").replaceChildren(
    alertsPanel(data, openHistory, now),
    checksPanel(data.watches, now),
    usagePanel(data),
  );
}

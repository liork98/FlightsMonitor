import { airportPicker } from "./airport-picker.js";
import { watchCard } from "./card.js";
import { summarize } from "./deal.js";
import { el, shortDateTime } from "./dom.js";
import { place } from "./places.js";

const $ = (selector) => document.querySelector(selector);
const openCards = new Set();

async function api(path, method = "GET", body) {
  const options = { method };
  if (method !== "GET") {
    options.headers = { "content-type": "application/json" };
    options.body = JSON.stringify(body ?? {});
  }
  const response = await fetch(`/api/${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && path !== "login") showLogin();
  throw new Error(data.error || "Request failed");
}

let toastTimer;
function toast(message) {
  const node = $("#toast");
  // A modal dialog covers everything outside it, so the toast has to move inside.
  (document.querySelector("dialog[open]") ?? document.body).append(node);
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (node.hidden = true), 5000);
}

async function run(button, action) {
  button.disabled = true;
  try {
    await action();
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

function showLogin() {
  for (const dialog of document.querySelectorAll("dialog")) dialog.close();
  $("#app").hidden = true;
  $("#login").hidden = false;
}

function actionButtons(watch) {
  const button = (emoji, text, action, className = "") => {
    const node = el("button", { className }, el("span", { ariaHidden: "true" }, emoji), text);
    node.onclick = () => run(node, action);
    return node;
  };
  const path = `watches/${watch.id}`;

  return [
    button("🔄", "Check", async () => {
      await api(`${path}/check`, "POST");
      await refresh();
    }),
    button(watch.active ? "⏸️" : "▶️", watch.active ? "Pause" : "Resume", async () => {
      await api(path, "PATCH", { active: !watch.active });
      await refresh();
    }),
    button("🔔", "Alert %", async () => {
      const value = prompt("Alert when the price drops by what percent? (5-70)", watch.threshold);
      if (value === null) return;
      await api(path, "PATCH", { threshold: Number(value) });
      await refresh();
    }),
    button("🗑️", "Delete", async () => {
      if (!confirm(`Stop watching ${place(watch.origin).city} to ${place(watch.destination).city}?`)) return;
      await api(path, "DELETE");
      await refresh();
    }, "danger"),
  ];
}

function renderWatches(watches) {
  // Deals first, paused last.
  const rank = (watch) => (!watch.active ? 2 : summarize(watch).status.tone === "deal" ? 0 : 1);
  const cards = [...watches].sort((a, b) => rank(a) - rank(b)).map((watch) =>
    watchCard(watch, {
      open: openCards.has(watch.id),
      onToggle: (open) => (open ? openCards.add(watch.id) : openCards.delete(watch.id)),
      actions: actionButtons(watch),
    }));

  const empty = el("div", { className: "empty" },
    el("span", { className: "big-emoji" }, "🌍"),
    el("p", {}, "Where do you want to go?"),
  );
  $("#watches").replaceChildren(...(cards.length ? cards : [empty]));
}

function renderAlerts(alerts) {
  const items = alerts.map((alert) => {
    const [title, ...rest] = alert.message.split("\n").filter(Boolean);
    const readable = title.replace(/\b[A-Z]{3}\b/g, (code) => {
      const { known, flag, city } = place(code);
      return known ? `${flag} ${city}` : code;
    });
    return el("details", { className: "alert" },
      el("summary", {},
        el("strong", {}, readable),
        el("span", {}, rest[0]),
        el("small", {}, shortDateTime(alert.at), !alert.sent_at && " · not sent to Telegram"),
      ),
      el("p", { className: "pre" }, rest.slice(1).join("\n")),
    );
  });

  const empty = el("div", { className: "empty" },
    el("span", { className: "big-emoji" }, "😴"),
    el("p", {}, "No drops yet"),
  );
  $("#alert-list").replaceChildren(...(items.length ? items : [empty]));
}

function renderSettings(data) {
  $("#searches").textContent = data.searchesLeft ?? "Not connected";
  $("#interval").textContent = `Every ${data.intervalHours} hours`;
  $("#telegram").textContent = data.telegramReady ? "✅ Connected" : "Not connected";

  // The main screen only mentions setup when something is broken.
  const problems = [
    data.searchesLeft === null && "⚠️ Flight prices are not connected",
    !data.telegramReady && "⚠️ Telegram is not connected",
  ].filter(Boolean);
  $("#problems").textContent = problems.join("\n");
  $("#problems").hidden = !problems.length;
}

async function refresh() {
  const data = await api("dashboard");
  $("#login").hidden = true;
  $("#app").hidden = false;
  renderWatches(data.watches);
  renderAlerts(data.alerts);
  renderSettings(data);
}

$("#login-form").onsubmit = (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  run(form.querySelector("button"), async () => {
    await api("login", "POST", { password: form.elements.password.value });
    form.reset();
    await refresh();
  });
};

const watchForm = $("#watch-form");
const field = (name) => watchForm.elements.namedItem(name);

function updateTripType() {
  const oneWay = field("trip").value === "oneway";
  $("#nights").hidden = oneWay;
  field("min_nights").disabled = field("max_nights").disabled = oneWay;
}
field("trip").onchange = updateTripType;

const HOME_AIRPORT = "TLV";
const from = airportPicker(field("origin"));
const to = airportPicker(field("destination"));

$("#add").onclick = () => {
  watchForm.reset();
  updateTripType();
  from.set(HOME_AIRPORT);
  to.set(null);
  to.preload();
  $("#form-error").textContent = "";
  $("#editor").showModal();
};
$("#show-alerts").onclick = () => $("#alerts").showModal();
$("#show-settings").onclick = () => $("#settings").showModal();
for (const button of document.querySelectorAll("[data-close]")) {
  button.onclick = () => button.closest("dialog").close();
}

watchForm.onsubmit = (event) => {
  event.preventDefault();
  const stops = field("max_stops").value;
  const body = {
    round_trip: field("trip").value === "round",
    earliest: field("earliest").value,
    latest: field("latest").value,
    min_nights: Number(field("min_nights").value),
    max_nights: Number(field("max_nights").value),
    max_stops: stops === "any" ? null : Number(stops),
    adults: Number(field("adults").value),
    carry_on: field("carry_on").checked,
    checked_bag: field("checked_bag").checked,
    threshold: Number(field("threshold").value),
  };
  run(watchForm.querySelector("button.primary"), async () => {
    $("#form-error").textContent = "";
    const origin = await from.value();
    if (!origin) return;
    const destination = await to.value();
    if (!destination) return;
    try {
      await api("watches", "POST", { ...body, origin, destination });
    } catch (error) {
      $("#form-error").textContent = error.message;
      $("#form-error").scrollIntoView({ block: "nearest" });
      return;
    }
    $("#editor").close();
    await refresh();
    toast("👀 Watching! The first check is within 15 minutes.");
  });
};

$("#test-telegram").onclick = (event) =>
  run(event.currentTarget, async () => {
    await api("test-telegram", "POST");
    toast("📨 Sent. Check Telegram.");
  });

$("#logout").onclick = (event) =>
  run(event.currentTarget, async () => {
    await api("logout", "POST");
    showLogin();
  });

refresh().catch((error) => {
  showLogin();
  if (error.message !== "Please log in") toast(error.message);
});

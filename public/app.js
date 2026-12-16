import { airportPicker } from "./airport-picker.js";
import { watchCard } from "./card.js";
import { summarize } from "./deal.js";
import { el } from "./dom.js";
import { nearbyPicker } from "./nearby-picker.js";
import { createNotifications } from "./notifications.js";
import { renderOverview } from "./overview.js";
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
    button(watch.notify ? "🔔" : "🔕", "Notify", () => notifications.show("manage", watch.id)),
    button("🗑️", "Delete", async () => {
      if (!confirm(`Stop watching ${place(watch.origin).city} to ${place(watch.destination).city}?`)) return;
      await api(path, "DELETE");
      await refresh();
    }, "danger"),
  ];
}

function renderWatches({ watches, intervalHours }) {
  const now = Date.now();
  // Deals first, paused last.
  const rank = (watch) => {
    if (!watch.active) return 2;
    const { status, alternative } = summarize(watch);
    return status.tone === "deal" || alternative?.isDrop ? 0 : 1;
  };
  const cards = [...watches].sort((a, b) => rank(a) - rank(b)).map((watch) =>
    watchCard(watch, {
      open: openCards.has(watch.id),
      onToggle: (open) => (open ? openCards.add(watch.id) : openCards.delete(watch.id)),
      actions: actionButtons(watch),
      editNearby: () => editNearby(watch),
      intervalHours,
      now,
    }));

  const empty = el("div", { className: "empty" },
    el("span", { className: "big-emoji" }, "🌍"),
    el("p", {}, "Where do you want to go?"),
  );
  $("#watches").replaceChildren(...(cards.length ? cards : [empty]));
}

function renderSettings(data) {
  $("#searches").textContent = data.searchesLeft ?? "Not connected";
  $("#interval").textContent = `Every ${data.intervalHours} hours`;
  $("#telegram").textContent = data.fakeTelegram ? "🧪 Fake" : data.telegramReady ? "✅ Connected" : "Not connected";
  $("#demo").textContent = [
    data.fakePrices && "🧪 Demo: prices are made up",
    data.fakeTelegram && "🧪 Telegram is fake, so nothing reaches your phone. To connect it, run: npm run telegram",
  ].filter(Boolean).join("\n");
  $("#demo").hidden = !data.fakePrices && !data.fakeTelegram;

  // The main screen only mentions setup when something is broken.
  const problems = [
    data.searchesLeft === null && "⚠️ Flight prices are not connected",
    !data.telegramReady && "⚠️ Telegram is not connected",
  ].filter(Boolean);
  $("#problems").textContent = problems.join("\n");
  $("#problems").hidden = !problems.length;
}

let refreshes = 0;
async function refresh() {
  const request = ++refreshes;
  const data = await api("dashboard");
  if (request !== refreshes) return; // A newer refresh will show newer data.
  $("#login").hidden = true;
  $("#app").hidden = false;
  renderWatches(data);
  renderOverview(data, () => notifications.show("history"));
  notifications.render(data);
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
const newNearby = nearbyPicker($("#new-nearby"));
const route = {};
const routeChanged = (end) => (code) => {
  route[end] = code;
  // While an airport is being typed there is no route yet.
  newNearby.setRoute(route.from ?? null, route.to ?? null);
};
const from = airportPicker(field("origin"), routeChanged("from"));
const to = airportPicker(field("destination"), routeChanged("to"));

const savedNearby = nearbyPicker($("#saved-nearby"));
let editedWatch;
function editNearby(watch) {
  editedWatch = watch;
  $("#nearby-route").textContent = `Around ${place(watch.destination).flag} ${place(watch.destination).city}`;
  $("#nearby-error").textContent = "";
  $("#nearby-editor").showModal();
  savedNearby
    .load(watch.origin, watch.destination, watch.nearby.map((option) => option.airport))
    .catch(() => toast("Could not load nearby airports"));
}
$("#save-nearby").onclick = (event) =>
  run(event.currentTarget, async () => {
    try {
      await api(`watches/${editedWatch.id}`, "PATCH", { nearby: savedNearby.value() });
    } catch (error) {
      $("#nearby-error").textContent = error.message;
      return;
    }
    $("#nearby-editor").close();
    await refresh();
    toast("🧭 Saved. It applies from the next check.");
  });

$("#add").onclick = () => {
  watchForm.reset();
  updateTripType();
  newNearby.reset();
  from.set(HOME_AIRPORT);
  to.set(null);
  to.preload();
  $("#form-error").textContent = "";
  $("#editor").showModal();
};
const notifications = createNotifications({ api, refresh, toast, run });
$("#show-notifications").onclick = () => notifications.show("history");
$("#notifications-off").onclick = () => notifications.show("manage");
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
      await api("watches", "POST", { ...body, origin, destination, nearby: newNearby.value() });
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

$("#logout").onclick = (event) =>
  run(event.currentTarget, async () => {
    await api("logout", "POST");
    showLogin();
  });

// Relative times and prices go stale while the tab or home-screen app is in the background.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || $("#app").hidden) return;
  refresh().catch((error) => toast(error.message));
});

refresh().catch((error) => {
  showLogin();
  if (error.message !== "Please log in") toast(error.message);
});

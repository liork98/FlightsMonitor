import { el, shortDateTime } from "./dom.js";
import { place } from "./places.js";

const $ = (selector) => document.querySelector(selector);
const THRESHOLDS = [5, 10, 15, 20, 25, 30, 40, 50];

export function statusText(status, settings, fake) {
  return {
    sent: fake ? "🧪 Not really sent" : "✅ Sent",
    muted: "🔕 Muted",
    held: `🌙 Waiting until ${settings.quiet_until}`,
    waiting: "⏳ Waiting to send",
    failed: "⚠️ Not delivered",
  }[status];
}

/** "TLV ⇄ ATH" with flags and city names. */
export function readableTitle(title) {
  return title.replace(/\b[A-Z]{3}\b/g, (code) => {
    const { known, flag, city } = place(code);
    return known ? `${flag} ${city}` : code;
  });
}

function alertItem(alert, settings, fake) {
  const [title, ...rest] = alert.message.split("\n").filter(Boolean);
  return el("details", { className: "alert" },
    el("summary", {},
      el("strong", {}, readableTitle(title)),
      el("span", {}, rest[0]),
      el("small", {}, `${statusText(alert.status, settings, fake)} · ${shortDateTime(alert.at)}`),
    ),
    el("p", { className: "pre" }, rest.slice(1).join("\n")),
  );
}

export function createNotifications({ api, refresh, toast, run }) {
  const dialog = $("#notifications");
  const settingInputs = [...dialog.querySelectorAll("[data-setting]")];
  // Rows are reused, so a refresh doesn't take focus away from the control being used.
  const rows = new Map();
  let fake = false;

  // One save at a time, in the order the controls were changed.
  let saving = Promise.resolve();
  function save(path, body) {
    saving = saving.then(async () => {
      try {
        await api(path, "PATCH", body);
      } catch (error) {
        toast(error.message);
        document.activeElement?.blur(); // So the refresh can put the saved value back.
      }
      await refresh().catch((error) => toast(error.message));
    });
  }

  for (const input of settingInputs) {
    input.onchange = () => {
      const value = input.type === "checkbox" ? input.checked : input.value;
      if (value === "") return; // A time that is still being typed.
      save("notifications", { [input.dataset.setting]: value });
    };
  }

  function createRow(id) {
    const name = el("span");
    const toggle = el("input", { type: "checkbox" });
    toggle.setAttribute("role", "switch");
    toggle.onchange = () => save(`watches/${id}`, { notify: toggle.checked });

    const select = el("select");
    select.onchange = () => save(`watches/${id}`, { threshold: Number(select.value) });
    const threshold = el("label", { className: "threshold" }, "Alert me at", select);

    const node = el("div", { className: "flight-row" }, el("label", { className: "option" }, name, toggle), threshold);
    return { node, name, toggle, select, threshold };
  }

  function renderFlights(watches) {
    const ids = new Set(watches.map((watch) => watch.id));
    for (const [id, row] of rows) {
      if (ids.has(id)) continue;
      row.node.remove();
      rows.delete(id);
    }

    for (const watch of watches) {
      if (!rows.has(watch.id)) {
        rows.set(watch.id, createRow(watch.id));
        $("#flight-notifications").append(rows.get(watch.id).node);
      }
      const row = rows.get(watch.id);
      const to = place(watch.destination);
      const from = place(watch.origin);
      row.name.replaceChildren(
        `${to.flag} ${to.city}`,
        el("small", {}, `From ${from.city}${watch.active ? "" : " · Paused, not checking"}`),
      );
      row.toggle.checked = Boolean(watch.notify);
      row.toggle.setAttribute("aria-label", `Notify about ${from.city} to ${to.city}`);
      row.threshold.hidden = !watch.notify;

      if (document.activeElement !== row.select || !row.select.options.length) {
        const choices = [...new Set([...THRESHOLDS, watch.threshold])].sort((a, b) => a - b);
        row.select.replaceChildren(...choices.map((value) => el("option", { value }, `${value}% off`)));
        row.select.value = watch.threshold;
      }
    }
    $("#flights-heading").hidden = !watches.length;
  }

  function render({ alerts, watches, notifications: settings, telegramReady, fakeTelegram }) {
    fake = fakeTelegram;
    for (const input of settingInputs) {
      const value = settings[input.dataset.setting];
      if (input.type === "checkbox") input.checked = Boolean(value);
      else if (input !== document.activeElement) input.value = value;
    }
    $("#notification-options").disabled = !settings.enabled;
    $("#quiet-times").hidden = !settings.quiet;
    $("#delivery").textContent = fake
      ? "Fake, nothing reaches your phone"
      : !telegramReady ? "Not connected yet" : settings.enabled ? "On" : "Off, still checking prices";

    const off = !settings.enabled ? "🔕 Notifications are off" : !settings.price_drops ? "🔕 Price-drop alerts are off" : "";
    $("#notifications-off").hidden = !off;
    $("#notifications-off").textContent = off && `${off}. Tap to change`;
    $("#show-notifications").textContent = settings.enabled ? "🔔" : "🔕";

    const empty = el("div", { className: "empty" },
      el("span", { className: "big-emoji" }, "😴"),
      el("p", {}, "No notifications yet"),
    );
    $("#alert-list").replaceChildren(...(alerts.length ? alerts.map((alert) => alertItem(alert, settings, fake)) : [empty]));
    $("#clear-history").hidden = !alerts.some((alert) => ["sent", "muted", "failed"].includes(alert.status));

    renderFlights(watches);
  }

  function selectTab(name) {
    for (const tab of dialog.querySelectorAll("[data-tab]")) {
      const selected = tab.dataset.tab === name;
      tab.setAttribute("aria-pressed", String(selected));
      $(`#${tab.dataset.tab}-tab`).hidden = !selected;
    }
  }
  for (const tab of dialog.querySelectorAll("[data-tab]")) tab.onclick = () => selectTab(tab.dataset.tab);

  $("#clear-history").onclick = (event) =>
    run(event.currentTarget, async () => {
      if (!confirm("Clear the notification history?")) return;
      await api("alerts", "DELETE");
      await refresh();
    });

  $("#test-telegram").onclick = (event) =>
    run(event.currentTarget, async () => {
      await api("test-telegram", "POST");
      toast(fake ? "🧪 Went to the fake Telegram. Connect a real bot with: npm run telegram" : "📨 Sent. Check Telegram.");
    });

  function show(tab, watchId) {
    selectTab(tab);
    dialog.showModal();
    dialog.scrollTop = 0;
    const row = rows.get(watchId);
    if (row) {
      row.node.scrollIntoView({ block: "center" });
      row.toggle.focus({ preventScroll: true });
    }
    saving.then(refresh).catch((error) => toast(error.message));
  }

  return { render, show };
}

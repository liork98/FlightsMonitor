import { el } from "./dom.js";
import { place } from "./places.js";

const RADII = [100, 250, 500];

let nearbyModule;
function loadNearby() {
  nearbyModule ??= import("./airport-nearby.js").catch((error) => {
    nearbyModule = undefined;
    throw error;
  });
  return nearbyModule;
}

/** "Also check nearby airports": a distance, then the airports to include. */
export function nearbyPicker(root) {
  let origin = null;
  let destination = null;
  let selected = new Set();
  let edits = 0;

  const radius = el("select", {},
    el("option", { value: "0" }, "Off"),
    ...RADII.map((km) => el("option", { value: km }, `Within ${km} km`)),
  );
  const hint = el("p", { className: "hint" });
  const list = el("div", { className: "nearby-options" });
  root.replaceChildren(el("label", {}, "🧭 Nearby airports", radius), list, hint);

  function updateHint(count, max) {
    hint.textContent = !count
      ? "None selected, so nearby airports are off."
      : `${count} of up to ${max}. Adds 1 search to each check, so checks are less frequent. Getting from there isn't included.`;
  }

  async function update({ preselect }) {
    const edit = ++edits;
    const km = Number(radius.value);
    if (preselect) selected = new Set();
    list.replaceChildren();
    hint.textContent = "";
    if (!km) return;
    if (!destination) {
      hint.textContent = "Choose where you're going first.";
      return;
    }

    try {
      const { nearbyAirports, MAX_NEARBY } = await loadNearby();
      if (edit !== edits) return; // Something changed while loading.
      const airports = nearbyAirports(origin, destination, km, [...selected]);
      if (preselect) selected = new Set(airports.filter((a) => a.preselected).map((a) => a.code));
      if (!airports.length) {
        hint.textContent = `No main airports within ${km} km of ${place(destination).city}.`;
        return;
      }

      const boxes = [];
      const sync = () => {
        for (const box of boxes) box.disabled = !box.checked && selected.size >= MAX_NEARBY;
        updateHint(selected.size, MAX_NEARBY);
      };
      const rows = airports.map(({ code, flag, city, country, km: distance }) => {
        const box = el("input", { type: "checkbox", value: code, checked: selected.has(code) });
        box.onchange = () => {
          if (box.checked) selected.add(code);
          else selected.delete(code);
          sync();
        };
        boxes.push(box);
        return el("label", { className: "option" },
          el("span", { className: "option-flag", ariaHidden: "true" }, flag),
          el("span", {}, city, el("small", {}, `${code} · ${country} · ${distance} km`)),
          box,
        );
      });
      list.replaceChildren(el("div", { className: "group" }, ...rows));
      sync();
    } catch {
      hint.textContent = "Could not load nearby airports. Choose the distance again to retry.";
    }
  }

  radius.onchange = () => update({ preselect: true });

  return {
    /** Call whenever either end of the route changes. */
    setRoute(from, to) {
      if (from === origin && to === destination) return;
      origin = from;
      destination = to;
      update({ preselect: true });
    },

    reset() {
      origin = destination = null;
      radius.value = "0";
      update({ preselect: true });
    },

    /** Shows a saved choice, using the smallest distance that covers it. */
    async load(from, to, codes) {
      origin = from;
      destination = to;
      selected = new Set(codes);
      radius.value = "0";
      const edit = ++edits;
      list.replaceChildren();
      hint.textContent = "";
      if (!codes.length) return;

      const { distanceKm } = await loadNearby();
      if (edit !== edits) return;
      const farthest = Math.max(...codes.map((code) => distanceKm(to, code)));
      radius.value = String(RADII.find((km) => farthest <= km) ?? RADII.at(-1));
      await update({ preselect: false });
    },

    value: () => (Number(radius.value) ? [...selected] : []),
  };
}

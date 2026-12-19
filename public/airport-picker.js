import { el } from "./dom.js";
import { place } from "./places.js";

let searchModule;
// Loaded on first use, so that the dashboard stays fast.
function loadSearch() {
  searchModule ??= import("./airport-search.js").catch((error) => {
    searchModule = undefined;
    throw error;
  });
  return searchModule;
}

// "London Heathrow" under the title "London" only needs to say "Heathrow".
const shortName = ({ name, city }) => (name.startsWith(`${city} `) ? name.slice(city.length + 1) : name);

/** A search box that suggests airports and remembers the code of the one picked. */
export function airportPicker(input, onChange = () => {}) {
  const { name } = input;
  const list = document.getElementById(`${name}-options`);
  const hint = document.getElementById(`${name}-hint`);
  let code = null;
  let options = [];
  let active = 0;

  function close() {
    list.hidden = true;
    options = [];
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function showHint(text, isError = false) {
    hint.textContent = text;
    hint.classList.toggle("error", isError);
    input.setAttribute("aria-invalid", String(isError));
  }

  function set(value) {
    code = value;
    close();
    if (!value) {
      input.value = "";
      showHint("");
      onChange(null);
      return;
    }
    const { flag, city, country } = place(value);
    input.value = `${city} (${value})`;
    showHint(`${flag} ${country}`);
    onChange(value);
  }

  function highlight(position) {
    active = position;
    [...list.children].forEach((node, i) => node.setAttribute("aria-selected", String(i === active)));
    input.setAttribute("aria-activedescendant", `${name}-option-${active}`);
  }

  function render() {
    const items = options.map((option, i) => {
      const item = el("li", { id: `${name}-option-${i}`, role: "option" },
        el("span", { className: "option-flag", ariaHidden: "true" }, option.flag),
        el("span", { className: "option-text" },
          el("strong", {}, option.city),
          el("small", {}, `${shortName(option)}, ${option.country}`),
        ),
        el("span", { className: "option-code" }, option.code),
      );
      // Keep focus in the input, or the list would close before the click lands.
      item.onmousedown = (event) => event.preventDefault();
      item.onclick = () => set(option.code);
      return item;
    });
    list.replaceChildren(...items);
    list.hidden = !options.length;
    input.setAttribute("aria-expanded", String(options.length > 0));
    if (options.length) highlight(0);
    else input.removeAttribute("aria-activedescendant");
  }

  input.oninput = async () => {
    if (code) onChange(null);
    code = null;
    const text = input.value;
    showHint("");
    try {
      const { searchAirports } = await loadSearch();
      // Skip if typing continued, or focus left, while the list was loading.
      if (input.value !== text || document.activeElement !== input) return;
      options = searchAirports(text);
      render();
      if (text.trim().length >= 3 && !options.length) showHint("🤔 No airport found");
    } catch {
      showHint("Could not load the airport list. Type again to retry.", true);
    }
  };

  input.onkeydown = (event) => {
    if (list.hidden || event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : options.length - 1;
      highlight((active + step) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      set(options[active].code);
    } else if (event.key === "Escape") {
      // Close just the list, not the whole dialog.
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  // Typing replaces an airport that was already picked.
  input.onfocus = input.onclick = () => code && input.select();

  async function commit() {
    if (code || !input.value.trim()) return;
    const text = input.value;
    const { resolveAirport } = await loadSearch();
    if (input.value !== text || code) return;
    const found = resolveAirport(text);
    if (found) set(found);
    else showHint("Pick an airport from the list", true);
  }

  input.onblur = () => {
    close();
    commit().catch(() => showHint("Could not load the airport list", true));
  };

  return {
    set,
    preload: () => loadSearch().catch(() => {}), // Retried, with an error message, on typing.
    /** The picked code, or null after pointing the user at this field. */
    async value() {
      await commit();
      if (code) return code;
      showHint("Pick an airport from the list", true);
      input.focus();
      return null;
    },
  };
}

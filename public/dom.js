// Children are always inserted as text or nodes, never as HTML.
// Falsy ones are skipped, including 0, because the database's booleans are 0 and 1 (`watch.carry_on && …`).
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

const moneyFormat = new Intl.NumberFormat("en", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
export const money = (value) => moneyFormat.format(value);

export const shortDate = (date) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export const shortDateTime = (time) =>
  new Date(time).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const rangeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
export function dateRange(from, to) {
  const start = new Date(`${from}T12:00:00`);
  return to ? rangeFormat.formatRange(start, new Date(`${to}T12:00:00`)) : rangeFormat.format(start);
}

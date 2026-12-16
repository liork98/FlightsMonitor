import { el, money, shortDate, shortDateTime } from "./dom.js";

const HEIGHT = 120;
const PAD = { top: 12, right: 8, bottom: 12, left: 58 };

function svg(tag, attributes = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text) node.textContent = text;
  return node;
}

export function priceChart(history) {
  const root = svg("svg", { height: HEIGHT, role: "img", tabindex: 0, "aria-label": "Price history before luggage" });
  const readout = el("output");
  const prices = history.map((point) => point.price);
  let min = Math.min(...prices);
  let max = Math.max(...prices);
  if (min === max) {
    min -= 10;
    max += 10;
  }
  const start = history[0].at;
  const span = history.at(-1).at - start || 1;
  const y = (price) => PAD.top + ((max - price) / (max - min)) * (HEIGHT - PAD.top - PAD.bottom);
  const cursor = svg("line", { class: "cursor", y1: PAD.top, y2: HEIGHT - PAD.bottom });
  const dot = svg("circle", { class: "dot", r: 5 });
  let x;
  let selected = history.length - 1;

  function select(index) {
    selected = Math.max(0, Math.min(history.length - 1, index));
    const point = history[selected];
    cursor.setAttribute("x1", x(point.at));
    cursor.setAttribute("x2", x(point.at));
    dot.setAttribute("cx", x(point.at));
    dot.setAttribute("cy", y(point.price));
    readout.textContent = `${shortDateTime(point.at)}: ${money(point.price)}`;
  }

  // Drawn at real pixel width, so text is not stretched on phones.
  function draw(width) {
    const plot = width - PAD.left - PAD.right;
    if (plot <= 0) return;
    x = (time) => PAD.left + ((time - start) / span) * plot;
    root.setAttribute("viewBox", `0 0 ${width} ${HEIGHT}`);
    root.replaceChildren(
      ...[max, min].flatMap((value) => [
        svg("line", { class: "grid", x1: PAD.left, x2: width - PAD.right, y1: y(value), y2: y(value) }),
        svg("text", { x: 0, y: y(value) + 4 }, money(value)),
      ]),
      cursor,
      svg("polyline", { class: "series", points: history.map((p) => `${x(p.at)},${y(p.price)}`).join(" ") }),
      dot,
    );
    select(selected);
  }

  root.onpointermove = root.onpointerdown = (event) => {
    if (!x) return;
    const position = event.clientX - root.getBoundingClientRect().left;
    let nearest = 0;
    history.forEach((point, i) => {
      if (Math.abs(x(point.at) - position) < Math.abs(x(history[nearest].at) - position)) nearest = i;
    });
    select(nearest);
  };
  root.onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step || !x) return;
    event.preventDefault();
    select(selected + step);
  };
  new ResizeObserver(([entry]) => draw(entry.contentRect.width)).observe(root);

  const rows = history.slice(-30).reverse().map((point) =>
    el("tr", {}, el("td", {}, shortDateTime(point.at)), el("td", {}, money(point.price)), el("td", {}, shortDate(point.depart))));

  return el("div", { className: "chart" },
    root,
    readout,
    el("details", {},
      el("summary", { className: "muted" }, "Show as table"),
      el("table", {},
        el("thead", {}, el("tr", {}, el("th", {}, "Checked"), el("th", {}, "Price"), el("th", {}, "Departure"))),
        el("tbody", {}, ...rows),
      ),
    ),
  );
}

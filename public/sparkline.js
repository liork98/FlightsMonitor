function svg(tag, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

/** A small price line, with the usual price as a gray line. The full chart is in the card's details. */
export function sparkline(history, usual) {
  const prices = history.map((point) => point.price);
  const values = usual === null ? prices : [...prices, usual];
  const min = Math.min(...values);
  const max = Math.max(...values);
  // With little movement, don't stretch small changes into big swings.
  const span = Math.max(max - min, max * 0.15, 1);
  const middle = (max + min) / 2;
  const y = (price) => 26 - ((price - middle) / span) * 40;
  const start = history[0].at;
  const time = history.at(-1).at - start || 1;
  const x = (at) => 3 + ((at - start) / time) * 292;

  // Stretched to the card's width, while non-scaling strokes keep the line and dot undistorted.
  const root = svg("svg", {
    class: "spark",
    viewBox: "0 0 300 52",
    preserveAspectRatio: "none",
    role: "img",
    "aria-label": "Price trend, with the usual price in gray",
  });
  if (usual !== null) root.append(svg("path", { class: "usual", d: `M3 ${y(usual)}H295` }));
  const end = history.at(-1);
  root.append(
    svg("path", { class: "trend", d: history.map((p, i) => `${i ? "L" : "M"}${x(p.at)} ${y(p.price)}`).join("") }),
    svg("path", { class: "end", d: `M${x(end.at)} ${y(end.price)}h.01` }),
  );
  return root;
}

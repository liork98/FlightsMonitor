/** Turns a watch into the one price and one status that its card shows. */
export function summarize(watch) {
  const latest = watch.history.at(-1);
  const wantsBags = Boolean(watch.carry_on || watch.checked_bag);
  const verified = watch.verified;
  // A verified price is only current if it belongs to the latest check.
  const confirmed = latest && verified?.total != null && verified.at === latest.at;
  const canEstimate = wantsBags && watch.extras !== null;
  const extras = canEstimate ? watch.extras : 0;

  const price = !latest ? null : confirmed ? verified.total : latest.price + extras;
  const usual = watch.usual === null ? null : watch.usual + extras;
  const change = price === null || !usual ? null : Math.round((price / usual - 1) * 100);

  let caption = "";
  if (latest && wantsBags) {
    caption = confirmed || canEstimate ? "with bags" : "before bags";
  }

  const estimated = Boolean(latest && canEstimate && !confirmed);
  return { price, usual, caption, estimated, status: statusOf(watch, change) };
}

function statusOf(watch, change) {
  if (!watch.active) return { emoji: "⏸️", text: "Paused", tone: "quiet" };
  if (watch.error) return { emoji: "⚠️", text: "Check failed", tone: "problem" };
  if (!watch.history.length) return { emoji: "⏳", text: "First check soon", tone: "quiet" };
  if (change === null) return { emoji: "🌱", text: "Learning prices", tone: "quiet" };
  if (-change >= watch.threshold) {
    return watch.note
      ? { emoji: "🔎", text: "Possible drop", tone: "quiet" }
      : { emoji: "🔥", text: `${-change}% off`, tone: "deal" };
  }
  if (change <= -3) return { emoji: "📉", text: `${-change}% lower`, tone: "quiet" };
  if (change >= 3) return { emoji: "📈", text: `${change}% higher`, tone: "quiet" };
  return { emoji: "😌", text: "Usual price", tone: "quiet" };
}

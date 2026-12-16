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
  const alternative = cheaperNearby(watch, latest, extras);
  return { price, usual, caption, estimated, alternative, status: statusOf(watch, change) };
}

/** The best nearby airport, if it is noticeably cheaper than the destination. Compared before bags. */
function cheaperNearby(watch, latest, extras) {
  if (!latest || !watch.active) return null;
  const priced = (watch.nearby ?? []).filter((option) => option.price !== null);
  if (!priced.length) return null;

  const best = priced.reduce((a, b) => (b.price < a.price ? b : a));
  if (best.price * 100 > latest.price * 95) return null;
  return {
    airport: best.airport,
    price: best.price + extras,
    estimated: extras > 0,
    saving: latest.price - best.price,
    isDrop: best.usual !== null && best.price * 100 <= best.usual * (100 - watch.threshold),
  };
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

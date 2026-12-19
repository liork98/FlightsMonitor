-- Comma-separated airport codes near the destination. Empty means off.
ALTER TABLE watches ADD COLUMN nearby TEXT NOT NULL DEFAULT '';
ALTER TABLE watches ADD COLUMN nearby_error TEXT;

CREATE TABLE nearby_prices (
  id INTEGER PRIMARY KEY,
  watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
  airport TEXT NOT NULL,
  at INTEGER NOT NULL,
  price INTEGER NOT NULL,
  depart TEXT NOT NULL,
  return_date TEXT,
  tried INTEGER NOT NULL DEFAULT 0 -- 1 once we spent searches confirming it as a drop.
);
CREATE INDEX nearby_prices_by_watch ON nearby_prices(watch_id, at);

-- NULL for the destination itself.
ALTER TABLE alerts ADD COLUMN airport TEXT;

CREATE TABLE watches (
  id INTEGER PRIMARY KEY,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  round_trip INTEGER NOT NULL,
  earliest TEXT NOT NULL,
  latest TEXT NOT NULL,
  min_nights INTEGER NOT NULL,
  max_nights INTEGER NOT NULL,
  max_stops INTEGER,
  adults INTEGER NOT NULL,
  carry_on INTEGER NOT NULL,
  checked_bag INTEGER NOT NULL,
  threshold INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  checked_at INTEGER,
  locked_until INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  note TEXT,
  extras INTEGER,
  extras_at INTEGER,
  candidate_price INTEGER,
  candidate_at INTEGER,
  verified_json TEXT
);

CREATE TABLE prices (
  id INTEGER PRIMARY KEY,
  watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  price INTEGER NOT NULL,
  depart TEXT NOT NULL,
  return_date TEXT
);
CREATE INDEX prices_by_watch ON prices(watch_id, at);

CREATE TABLE alerts (
  id INTEGER PRIMARY KEY,
  watch_id INTEGER REFERENCES watches(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  price INTEGER,
  message TEXT NOT NULL,
  sent_at INTEGER
);

CREATE TABLE login_attempts (
  ip TEXT NOT NULL,
  at INTEGER NOT NULL
);

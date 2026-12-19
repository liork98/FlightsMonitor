CREATE TABLE notification_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1), -- A single row, the site has one user.
  enabled INTEGER NOT NULL DEFAULT 1,
  price_drops INTEGER NOT NULL DEFAULT 1,
  problems INTEGER NOT NULL DEFAULT 1,
  quiet INTEGER NOT NULL DEFAULT 0,
  quiet_from TEXT NOT NULL DEFAULT '22:00', -- Israel time.
  quiet_until TEXT NOT NULL DEFAULT '08:00'
);
INSERT INTO notification_settings (id) VALUES (1);

ALTER TABLE watches ADD COLUMN notify INTEGER NOT NULL DEFAULT 1;

-- muted: recorded in the history, never sent.
ALTER TABLE alerts ADD COLUMN muted INTEGER NOT NULL DEFAULT 0;
-- hidden: cleared from the history, but still prevents repeat alerts.
ALTER TABLE alerts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;

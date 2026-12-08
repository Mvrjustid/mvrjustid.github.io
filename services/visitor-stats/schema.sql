-- CREATE IF NOT EXISTS makes rerunning this migration safe for existing counts.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  continent TEXT NOT NULL,
  region TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_created_at ON sessions(created_at);
CREATE TABLE IF NOT EXISTS counters (
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS count_new_session AFTER INSERT ON sessions
BEGIN
  INSERT INTO counters(key, value) VALUES ('total', 1)
    ON CONFLICT(key) DO UPDATE SET value = value + 1;
  INSERT INTO counters(key, value) VALUES ('continent:' || NEW.continent, 1)
    ON CONFLICT(key) DO UPDATE SET value = value + 1;
  INSERT INTO counters(key, value) VALUES ('region:' || NEW.region, 1)
    ON CONFLICT(key) DO UPDATE SET value = value + 1;
  INSERT OR IGNORE INTO metadata(key, value)
    VALUES ('since', strftime('%Y-%m-%dT%H:%M:%SZ', NEW.created_at, 'unixepoch'));
END;

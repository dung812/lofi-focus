-- Lofi Focus sync: Cloudflare D1 (SQLite). Apply once with:
--   npx wrangler d1 execute lofi-focus-sync --remote --file=worker/schema.sql
-- Safe to run again (every statement is IF NOT EXISTS). Only a hash of the share code is ever stored.

-- one row per share code; `seq` counts accepted writes and is the cursor clients pull by
CREATE TABLE IF NOT EXISTS codes (
  code_hash  TEXT PRIMARY KEY,
  seq        INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- one row per synced record: tasks, tags, items, checks, sessions, presets, prefs
CREATE TABLE IF NOT EXISTS records (
  code_hash  TEXT NOT NULL,
  store      TEXT NOT NULL,
  id         TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  seq        INTEGER NOT NULL,
  body       TEXT NOT NULL,
  PRIMARY KEY (code_hash, store, id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS records_by_seq ON records (code_hash, seq);

-- request counters per minute (per code and per client address), pruned on every request
CREATE TABLE IF NOT EXISTS rate (
  bucket TEXT NOT NULL,
  minute INTEGER NOT NULL,
  n      INTEGER NOT NULL,
  PRIMARY KEY (bucket, minute)
) WITHOUT ROWID;

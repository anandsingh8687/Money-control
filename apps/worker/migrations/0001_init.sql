-- The Worker's D1 schema. Contract: docs/API.md ("D1 schema").
-- Times are milliseconds since the epoch, flags are 0/1, JSON columns are TEXT that must parse.

-- One row per ad click (or per page visit that arrived without one).
CREATE TABLE clicks (
  sub_id        TEXT PRIMARY KEY CHECK (sub_id GLOB 'pc_*' AND length(sub_id) = 13),
  ts            INTEGER NOT NULL,
  arm           TEXT NOT NULL CHECK (arm IN ('page', 'direct')),
  utm_source    TEXT,
  utm_medium    TEXT,
  utm_campaign  TEXT,
  utm_term      TEXT,
  utm_content   TEXT,
  -- match keys, for CAPI only; the weekly cron clears them after 90 days
  fbc           TEXT,
  fbp           TEXT,
  ip            TEXT,
  ua            TEXT,
  answers       TEXT CHECK (answers IS NULL OR json_valid(answers)),
  tier          TEXT CHECK (tier IS NULL OR tier IN ('A', 'B', 'C', 'X')),
  points        INTEGER,
  completed     INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  qualified     INTEGER NOT NULL DEFAULT 0 CHECK (qualified IN (0, 1)),
  handed_off    INTEGER NOT NULL DEFAULT 0 CHECK (handed_off IN (0, 1)),
  rules_version TEXT NOT NULL
);
CREATE INDEX clicks_ts ON clicks (ts);
CREATE INDEX clicks_utm_content ON clicks (utm_content);

-- Page events; the id is shared with the browser pixel so Meta de-duplicates the two copies.
CREATE TABLE events (
  event_id TEXT PRIMARY KEY,
  sub_id   TEXT NOT NULL,
  name     TEXT NOT NULL CHECK (name IN ('PageView', 'BridgeStart', 'Qualified', 'OutboundClick')),
  ts       INTEGER NOT NULL,
  url      TEXT
);
CREATE INDEX events_sub_id ON events (sub_id, ts);

-- Every CSV the owner uploads, as a log; rows point at the upload that last changed them.
CREATE TABLE uploads (
  id      TEXT PRIMARY KEY,
  kind    TEXT NOT NULL CHECK (kind IN ('partner', 'spend')),
  ts      INTEGER NOT NULL,
  rows    INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  columns TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(columns))
);

-- The partner's report: the furthest stage seen per sub_id. A sub_id may have no click (unmatched).
CREATE TABLE outcomes (
  sub_id      TEXT PRIMARY KEY,
  stage       TEXT NOT NULL CHECK (stage IN ('started', 'offer', 'disbursed', 'rejected', 'unknown')),
  amount      REAL NOT NULL DEFAULT 0,
  payout      REAL NOT NULL DEFAULT 0,
  date        TEXT,
  imported_at INTEGER NOT NULL,
  upload_id   TEXT NOT NULL REFERENCES uploads (id)
);

-- The Meta Ads Manager export; replaced whole on every upload (month to date).
CREATE TABLE spend (
  id          INTEGER PRIMARY KEY,
  ad          TEXT NOT NULL,
  ad_name     TEXT,
  adset       TEXT,
  campaign    TEXT,
  date        TEXT,
  spend       REAL NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks      INTEGER NOT NULL DEFAULT 0,
  upload_id   TEXT NOT NULL REFERENCES uploads (id)
);
CREATE INDEX spend_ad ON spend (ad);

-- Versioned rule sets. No row means DEFAULT_RULES; at most one row is active.
CREATE TABLE rules (
  version    TEXT PRIMARY KEY,
  body       TEXT NOT NULL CHECK (json_valid(body)),
  created_at INTEGER NOT NULL,
  active     INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  note       TEXT
);
CREATE UNIQUE INDEX rules_one_active ON rules (active) WHERE active = 1;

-- Conversions API sends. Pending rows are retried until sent or until Meta's 7-day window closes.
CREATE TABLE capi_queue (
  event_id   TEXT PRIMARY KEY,
  sub_id     TEXT NOT NULL,
  name       TEXT NOT NULL CHECK (name IN ('PageView', 'BridgeStart', 'Qualified', 'OutboundClick', 'Disbursed')),
  ts         INTEGER NOT NULL,
  value      REAL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'expired')),
  attempts   INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  sent_at    INTEGER
);
CREATE INDEX capi_queue_status ON capi_queue (status, ts);

-- Weekly reports and re-fit proposals (the cron writes both in one row; the admin API may write either).
CREATE TABLE reports (
  id       INTEGER PRIMARY KEY,
  ts       INTEGER NOT NULL,
  markdown TEXT,
  refit    TEXT CHECK (refit IS NULL OR json_valid(refit)),
  CHECK (markdown IS NOT NULL OR refit IS NOT NULL)
);
CREATE INDEX reports_ts ON reports (ts);

-- Owner settings: "plan" (PlanInput) and "adNames" (ad id → name).
CREATE TABLE settings (
  key   TEXT PRIMARY KEY CHECK (key IN ('plan', 'adNames')),
  value TEXT NOT NULL CHECK (json_valid(value))
);

'use strict';
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { DB_PATH } = require('./config');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  role          TEXT NOT NULL DEFAULT 'sales',   -- admin | manager | sales
  title         TEXT,                            -- e.g. NDM, NDS, Sales Head
  regions       TEXT,                            -- free text: GJ, MH, South...
  brands        TEXT,                            -- EVamp | MobiLane | Both
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Only emails present here may complete signup.
CREATE TABLE IF NOT EXISTS allowed_emails (
  email      TEXT PRIMARY KEY,
  note       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Ad campaigns (Meta / Google). Each defines its own extra fields so the
-- "campaign wise customizable" lead form works.
CREATE TABLE IF NOT EXISTS campaigns (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  brand      TEXT NOT NULL,                      -- EVamp | MobiLane
  platform   TEXT NOT NULL DEFAULT 'Meta',       -- Meta | Google | Other
  fields     TEXT NOT NULL DEFAULT '[]',         -- JSON array of {key,label,type,options,required}
  active     INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  phone         TEXT,
  email         TEXT,
  brand         TEXT NOT NULL,                   -- EVamp | MobiLane
  source        TEXT NOT NULL,                   -- see SOURCES in server
  source_detail TEXT,
  occupation    TEXT,
  city          TEXT,
  state         TEXT,
  message       TEXT,
  campaign_id   INTEGER REFERENCES campaigns(id),
  extra         TEXT NOT NULL DEFAULT '{}',      -- JSON: campaign custom fields
  status        TEXT NOT NULL DEFAULT 'new',     -- new | assigned | in_progress | won | lost
  disposition   TEXT,                            -- relevant | not_relevant | interested | not_interested
  assigned_to   INTEGER REFERENCES users(id),
  next_followup TEXT,                            -- date of next follow-up
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every sales touch: follow-up date done, remark, disposition.
CREATE TABLE IF NOT EXISTS followups (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id       INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  followup_date TEXT,                            -- date the follow-up was done
  next_followup TEXT,                            -- optional next date set
  remark        TEXT,
  disposition   TEXT,                            -- relevant | not_relevant | interested | not_interested
  status        TEXT,                            -- optional new status
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_leads_assigned ON leads(assigned_to);
CREATE INDEX IF NOT EXISTS idx_leads_status   ON leads(status);
CREATE INDEX IF NOT EXISTS idx_followups_lead ON followups(lead_id);
`);

module.exports = db;

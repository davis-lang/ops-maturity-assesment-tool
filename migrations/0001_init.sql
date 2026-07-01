-- Opsfinitive Assessment Kiosk — initial schema

CREATE TABLE IF NOT EXISTS prospects (
  id TEXT PRIMARY KEY,
  ref_token TEXT UNIQUE NOT NULL,
  linkedin_name TEXT NOT NULL,
  company TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  invited_at TEXT
);

CREATE TABLE IF NOT EXISTS assessment_responses (
  id TEXT PRIMARY KEY,
  prospect_id TEXT NOT NULL REFERENCES prospects(id),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  answers_json TEXT NOT NULL DEFAULT '{}',
  scores_json TEXT,
  narrative_md TEXT,
  intel_md TEXT,
  total_seconds INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  prospect_id TEXT NOT NULL REFERENCES prospects(id),
  event_type TEXT NOT NULL,
  question_id TEXT,
  answer_id TEXT,
  timestamp TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_prospects_ref_token ON prospects(ref_token);
CREATE INDEX IF NOT EXISTS idx_assessment_responses_prospect ON assessment_responses(prospect_id);
CREATE INDEX IF NOT EXISTS idx_events_prospect ON events(prospect_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);

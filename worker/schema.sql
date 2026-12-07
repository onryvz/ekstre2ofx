CREATE TABLE IF NOT EXISTS telemetry_events (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  bank_id TEXT NOT NULL,
  account_type TEXT,
  status TEXT NOT NULL,
  tx_count INTEGER NOT NULL DEFAULT 0,
  diff_amount REAL DEFAULT 0,
  app_version TEXT NOT NULL,
  error_code TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_bank_created
  ON telemetry_events (bank_id, status, created_at);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  failure_type TEXT NOT NULL,
  detected_bank_id TEXT NOT NULL,
  account_type TEXT,
  user_bank_guess TEXT,
  contact_info TEXT,
  contact_type TEXT,
  user_note TEXT,
  app_version TEXT NOT NULL,
  layout_json TEXT NOT NULL,
  notified_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_reports_status_bank
  ON reports (status, detected_bank_id, created_at);

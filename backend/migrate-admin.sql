-- Apply once to a database created before account management.
ALTER TABLE users ADD COLUMN user_level TEXT NOT NULL DEFAULT 'student' CHECK (user_level IN ('student','editor','blocked'));
ALTER TABLE users ADD COLUMN access_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN created_at INTEGER;
ALTER TABLE users ADD COLUMN last_seen_at INTEGER;
ALTER TABLE users ADD COLUMN page_area TEXT;
ALTER TABLE users ADD COLUMN page_topic TEXT;
ALTER TABLE users ADD COLUMN page_at INTEGER;
CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id,expires_at);
CREATE TABLE IF NOT EXISTS account_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  topic_id TEXT,
  from_role TEXT,
  to_role TEXT,
  changed_at INTEGER NOT NULL,
  operation TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS event_actor ON account_events(actor_id,id DESC);
CREATE INDEX IF NOT EXISTS event_subject ON account_events(subject_id,id DESC);
CREATE INDEX IF NOT EXISTS event_expiry ON account_events(changed_at) WHERE operation IS NULL;

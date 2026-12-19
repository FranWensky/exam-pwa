CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_salt TEXT,
  password_hash TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS learned (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL,
  PRIMARY KEY (user_id, topic_id)
);

CREATE TABLE IF NOT EXISTS site_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  snow INTEGER NOT NULL CHECK (snow IN (0, 1)),
  announcement TEXT NOT NULL
);
INSERT OR IGNORE INTO site_settings (id, snow, announcement) VALUES (1, 0, '');

CREATE TABLE IF NOT EXISTS auth_limits (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_limits_expiry ON auth_limits(expires_at);

-- One row per account, ticket and list. A removed bookmark keeps its timestamp
-- so an old device cannot restore it when importing an earlier local copy.
CREATE TABLE IF NOT EXISTS ticket_library (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('saved','recent')),
  topic_id TEXT NOT NULL,
  changed_at INTEGER NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  PRIMARY KEY (user_id,kind,topic_id)
);
CREATE INDEX IF NOT EXISTS library_order ON ticket_library(user_id,kind,changed_at DESC);

-- Legacy revisions are retained for installations that migrate a single transcript.
CREATE TABLE IF NOT EXISTS tutor_revisions (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tutor_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  chat_id TEXT NOT NULL DEFAULT 'main',
  topic TEXT NOT NULL,
  question TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('answer','clarify','limit','fallback')),
  answer TEXT NOT NULL,
  sources TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tutor_order ON tutor_messages(user_id,id DESC);

CREATE TABLE IF NOT EXISTS tutor_chats (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chat_id TEXT NOT NULL,
  title TEXT,
  created_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id,chat_id)
);
CREATE INDEX IF NOT EXISTS tutor_chat_order ON tutor_messages(user_id,chat_id,id DESC);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_salt TEXT,
  password_hash TEXT,
  user_level TEXT NOT NULL DEFAULT 'student' CHECK (user_level IN ('student','editor','blocked')),
  access_version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER,
  last_seen_at INTEGER,
  page_area TEXT,
  page_topic TEXT,
  page_at INTEGER,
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

CREATE TABLE IF NOT EXISTS study_data (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL, payload TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL,
 PRIMARY KEY (user_id,name)
);
CREATE TABLE IF NOT EXISTS study_days (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 day TEXT NOT NULL, seconds INTEGER NOT NULL DEFAULT 0, touched INTEGER NOT NULL,
 PRIMARY KEY (user_id,day)
);
CREATE TABLE IF NOT EXISTS study_points (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL, points INTEGER NOT NULL, stamp INTEGER NOT NULL,
 PRIMARY KEY (user_id,reason)
);
INSERT OR IGNORE INTO study_points SELECT user_id,'learn:'||topic_id,10,0 FROM learned;
CREATE TABLE IF NOT EXISTS study_exams (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 topic TEXT NOT NULL, started INTEGER NOT NULL, deadline INTEGER NOT NULL, stage INTEGER NOT NULL,
 answer TEXT NOT NULL DEFAULT '', followup TEXT NOT NULL DEFAULT '', reply TEXT NOT NULL DEFAULT '',
 score INTEGER, feedback TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS exam_user ON study_exams(user_id,started DESC);
CREATE TABLE IF NOT EXISTS duel_rooms (
 id TEXT PRIMARY KEY, host INTEGER NOT NULL REFERENCES users(id), guest INTEGER REFERENCES users(id),
 subject TEXT NOT NULL, created INTEGER NOT NULL, started INTEGER, rounds TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS duel_host ON duel_rooms(host,created DESC);
CREATE INDEX IF NOT EXISTS duel_guest ON duel_rooms(guest,created DESC);
CREATE TABLE IF NOT EXISTS duel_plays (
 room TEXT NOT NULL REFERENCES duel_rooms(id) ON DELETE CASCADE, player INTEGER NOT NULL REFERENCES users(id),
 round INTEGER NOT NULL, choice INTEGER NOT NULL, points INTEGER NOT NULL, PRIMARY KEY(room,player,round)
);
CREATE TABLE IF NOT EXISTS editions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, payload TEXT NOT NULL, parent INTEGER NOT NULL,
 stamp INTEGER NOT NULL, editor INTEGER NOT NULL REFERENCES users(id), UNIQUE(item,parent)
);
CREATE INDEX IF NOT EXISTS latest_edition ON editions(item,id DESC);
CREATE TABLE IF NOT EXISTS study_assets (
 id TEXT NOT NULL, part INTEGER NOT NULL, mime TEXT NOT NULL, filename TEXT NOT NULL, data BLOB NOT NULL,
 editor INTEGER NOT NULL REFERENCES users(id), stamp INTEGER NOT NULL, PRIMARY KEY(id,part)
);
CREATE TABLE IF NOT EXISTS corrections (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 topic TEXT NOT NULL, text TEXT NOT NULL, stamp INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS bulletins (
 target TEXT,
 id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, stamp INTEGER NOT NULL, editor INTEGER NOT NULL REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS push_devices (
 endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 notified INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, retries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_user ON push_devices(user_id);
CREATE INDEX IF NOT EXISTS push_pending ON push_devices(notified);

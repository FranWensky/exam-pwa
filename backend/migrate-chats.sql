-- Apply once to the previous account-wide chat schema before deploying the Worker.
ALTER TABLE tutor_messages ADD COLUMN chat_id TEXT NOT NULL DEFAULT 'main';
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
INSERT INTO tutor_chats (user_id,chat_id,created_at,revision)
SELECT u.id,'main',COALESCE((SELECT MIN(m.created_at) FROM tutor_messages m WHERE m.user_id=u.id),0),
       COALESCE(r.revision,0)
FROM users u LEFT JOIN tutor_revisions r ON r.user_id=u.id;

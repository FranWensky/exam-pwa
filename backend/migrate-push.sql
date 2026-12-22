ALTER TABLE bulletins ADD COLUMN target TEXT;
CREATE TABLE IF NOT EXISTS push_devices (
 endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 notified INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, retries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_user ON push_devices(user_id);
CREATE INDEX IF NOT EXISTS push_pending ON push_devices(notified);

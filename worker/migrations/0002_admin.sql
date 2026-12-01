-- LUNULA — этап 3: rate limit админ-логина и индексы сессий.
-- admin_users/admin_sessions созданы в 0001_init.sql.

CREATE TABLE admin_login_throttle (
  key           TEXT PRIMARY KEY, -- SHA-256(IP)
  window_start  INTEGER NOT NULL,
  attempts      INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER
);

CREATE INDEX idx_admin_sessions_admin ON admin_sessions (admin_id);
CREATE INDEX idx_admin_throttle_blocked ON admin_login_throttle (blocked_until);

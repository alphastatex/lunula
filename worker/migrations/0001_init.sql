-- LUNULA — начальная схема D1.
-- Время хранится как Unix-секунды UTC; сетка 15 мин; буфер 15 мин.

PRAGMA foreign_keys = ON;

CREATE TABLE services (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  slug          TEXT    NOT NULL UNIQUE,
  name_ru       TEXT    NOT NULL,
  duration_min  INTEGER NOT NULL CHECK (duration_min > 0),
  price_rub     INTEGER NOT NULL CHECK (price_rub >= 0),
  buffer_min    INTEGER NOT NULL DEFAULT 15 CHECK (buffer_min >= 0),
  active        INTEGER NOT NULL DEFAULT 1,
  sort          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE masters (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  slug     TEXT    NOT NULL UNIQUE,
  name_ru  TEXT    NOT NULL,
  role     TEXT    NOT NULL DEFAULT 'master',
  bio      TEXT,
  active   INTEGER NOT NULL DEFAULT 1,
  sort     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE master_services (
  master_id  INTEGER NOT NULL REFERENCES masters(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (master_id, service_id)
);

CREATE TABLE designs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT    NOT NULL UNIQUE,
  name_ru    TEXT    NOT NULL,
  swatch_hex TEXT    NOT NULL,
  image_path TEXT,
  active     INTEGER NOT NULL DEFAULT 1,
  sort       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE working_hours (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  master_id  INTEGER NOT NULL REFERENCES masters(id) ON DELETE CASCADE,
  weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min  INTEGER NOT NULL CHECK (start_min BETWEEN 0 AND 1440),
  end_min    INTEGER NOT NULL CHECK (end_min BETWEEN 0 AND 1440),
  active     INTEGER NOT NULL DEFAULT 1,
  UNIQUE (master_id, weekday),
  CHECK (end_min > start_min)
);

CREATE TABLE time_off (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  master_id  INTEGER NOT NULL REFERENCES masters(id) ON DELETE CASCADE,
  starts_at  INTEGER NOT NULL,
  ends_at    INTEGER NOT NULL,
  reason     TEXT,
  CHECK (ends_at > starts_at)
);

CREATE TABLE clients (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_user_id TEXT UNIQUE,
  name             TEXT NOT NULL,
  phone            TEXT NOT NULL,
  created_at       INTEGER NOT NULL
);

CREATE TABLE appointments (
  id              TEXT    PRIMARY KEY,
  client_id       INTEGER NOT NULL REFERENCES clients(id),
  master_id       INTEGER NOT NULL REFERENCES masters(id),
  service_id      INTEGER NOT NULL REFERENCES services(id),
  design_id       INTEGER REFERENCES designs(id),
  slot_start      INTEGER NOT NULL,
  slot_end        INTEGER NOT NULL,
  status          TEXT    NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled', 'no_show')),
  idempotency_key TEXT    NOT NULL UNIQUE,
  comment         TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  CHECK (slot_end > slot_start)
);

-- Занятость 15-мин сетки, включая буфер. PK — главный замок от двойной записи.
CREATE TABLE appointment_slots (
  master_id      INTEGER NOT NULL REFERENCES masters(id),
  slot_start     INTEGER NOT NULL,
  appointment_id TEXT    NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  PRIMARY KEY (master_id, slot_start)
);

CREATE TABLE admin_users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  salt          TEXT    NOT NULL,
  iterations    INTEGER NOT NULL DEFAULT 100000,
  created_at    INTEGER NOT NULL
);

CREATE TABLE admin_sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id   INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE notifications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id TEXT    NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  kind           TEXT    NOT NULL CHECK (kind IN ('owner', 'remind24', 'remind2')),
  scheduled_at   INTEGER NOT NULL,
  sent_at        INTEGER,
  status         TEXT    NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'sent', 'failed', 'skipped'))
);

CREATE INDEX idx_appointments_master_start ON appointments (master_id, slot_start);
CREATE INDEX idx_appointments_client ON appointments (client_id);
CREATE INDEX idx_appointments_status ON appointments (status);
CREATE INDEX idx_slots_start ON appointment_slots (slot_start);
CREATE INDEX idx_time_off_master_range ON time_off (master_id, starts_at, ends_at);
CREATE INDEX idx_notifications_due ON notifications (status, scheduled_at);
CREATE INDEX idx_admin_sessions_expiry ON admin_sessions (expires_at);

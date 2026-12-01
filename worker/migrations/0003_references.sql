-- LUNULA — этап 4: метаданные референсов к записи.
-- Сами файлы лежат в приватном R2-бакете REFERENCES; публичных URL нет.

CREATE TABLE appointment_references (
  id            TEXT    PRIMARY KEY,
  appointment_id TEXT   NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  r2_key        TEXT    NOT NULL UNIQUE,
  content_type  TEXT    NOT NULL,
  size_bytes    INTEGER NOT NULL CHECK (size_bytes > 0),
  sort          INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL
);

CREATE INDEX idx_appointment_references_appointment
  ON appointment_references (appointment_id, sort);

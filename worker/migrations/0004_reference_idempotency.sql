-- LUNULA — идемпотентная догрузка референсов (ретрай одного файла).
ALTER TABLE appointment_references ADD COLUMN upload_key TEXT;

CREATE UNIQUE INDEX idx_appointment_references_upload_key
  ON appointment_references (upload_key)
  WHERE upload_key IS NOT NULL;

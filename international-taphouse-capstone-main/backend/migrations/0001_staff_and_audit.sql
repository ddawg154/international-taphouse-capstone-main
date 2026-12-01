-- Up Migration

CREATE TABLE staff_users (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  firebase_uid   TEXT NOT NULL UNIQUE,
  email          TEXT NOT NULL UNIQUE,
  display_name   TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('manager', 'staff')),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  deactivated_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-only: the API exposes no update or delete path for this table.
CREATE TABLE audit_log (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_user_id BIGINT NOT NULL REFERENCES staff_users (id) ON DELETE RESTRICT,
  action        TEXT NOT NULL,
  entity_type   TEXT NOT NULL,
  entity_id     BIGINT NOT NULL,
  changes       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_staff_user_idx ON audit_log (staff_user_id, created_at);
CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id);

-- Down Migration

DROP TABLE audit_log;
DROP TABLE staff_users;

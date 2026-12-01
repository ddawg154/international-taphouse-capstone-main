-- Up Migration

-- Drink requests and ideas for the bar, sent by staff from the Staff portal.
-- The manager reads them in the portal's Suggestions section.
CREATE TABLE staff_suggestions (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('drink', 'idea')),
  body           TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  submitted_name TEXT,
  staff_user_id  BIGINT NOT NULL REFERENCES staff_users (id) ON DELETE RESTRICT,
  status         TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done')),
  handled_by     BIGINT REFERENCES staff_users (id) ON DELETE RESTRICT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX staff_suggestions_status_idx ON staff_suggestions (status, created_at);

-- Down Migration

DROP TABLE staff_suggestions;

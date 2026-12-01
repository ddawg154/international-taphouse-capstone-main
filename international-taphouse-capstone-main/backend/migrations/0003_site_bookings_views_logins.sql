-- Up Migration

-- Booking requests (spec §3.3). A request is something staff confirm by hand;
-- nothing here takes payment.
CREATE TABLE booking_requests (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_date        DATE NOT NULL,
  start_time        TIME NOT NULL,
  party_size        INTEGER NOT NULL CHECK (party_size > 0),
  event_type        TEXT NOT NULL,
  -- Contact details and notes are nulled by the 90-day retention purge (spec §6.3).
  contact_name      TEXT,
  contact_email     TEXT,
  contact_phone     TEXT,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'new'
                    CHECK (status IN ('new', 'confirmed', 'declined', 'cancelled')),
  handled_by        BIGINT REFERENCES staff_users (id) ON DELETE RESTRICT,
  contact_purged_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX booking_requests_event_date_idx ON booking_requests (event_date);
CREATE INDEX booking_requests_status_idx ON booking_requests (status, event_date);

-- One row per counted drink view (spec §3.3). No names, emails, IPs, or user
-- agents. The browser only sends a view after the card has been open 3 seconds.
CREATE TABLE view_events (
  id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  beer_id   BIGINT NOT NULL REFERENCES beers (id) ON DELETE CASCADE,
  visit_id  UUID NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- "Ignore repeat views of the same beer within one visit" as a database rule.
  CONSTRAINT view_events_visit_beer_key UNIQUE (visit_id, beer_id)
);

CREATE INDEX view_events_beer_viewed_idx ON view_events (beer_id, viewed_at);
CREATE INDEX view_events_viewed_idx ON view_events (viewed_at);

-- Password logins for AUTH_MODE=local (src/site/). Used until iTap's Firebase
-- project exists. With AUTH_MODE=firebase this table is simply unused.
CREATE TABLE staff_credentials (
  staff_user_id       BIGINT PRIMARY KEY REFERENCES staff_users (id) ON DELETE CASCADE,
  -- scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>
  password_hash       TEXT NOT NULL,
  password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Down Migration

DROP TABLE staff_credentials;
DROP TABLE view_events;
DROP TABLE booking_requests;

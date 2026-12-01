-- Up Migration

-- "Staff Pick of the Day": an employee's favorite drink for one day, shown in
-- its own section on the public Menu page. pick_date is the Columbia (Central) date.
CREATE TABLE staff_picks (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  beer_id       BIGINT NOT NULL REFERENCES beers (id) ON DELETE CASCADE,
  staff_name    TEXT NOT NULL CHECK (length(staff_name) BETWEEN 1 AND 40),
  note          TEXT CHECK (length(note) <= 200),
  pick_date     DATE NOT NULL,
  staff_user_id BIGINT NOT NULL REFERENCES staff_users (id) ON DELETE RESTRICT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX staff_picks_date_idx ON staff_picks (pick_date, created_at);

-- Down Migration

DROP TABLE staff_picks;

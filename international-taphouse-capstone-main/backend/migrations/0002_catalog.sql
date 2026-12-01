-- Up Migration

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE breweries (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  -- ISO 3166-1 alpha-2. Every beer takes its country of origin from its brewery.
  country_code CHAR(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  city         TEXT,
  website_url  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE styles (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The fixed list behind the recommendation vector; no free-text ingredients.
CREATE TABLE ingredients (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  category   TEXT NOT NULL CHECK (category IN ('malt', 'hop', 'yeast', 'adjunct', 'other')),
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per beer per serving type: a beer sold on draft and in bottles is two rows.
CREATE TABLE beers (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name             TEXT NOT NULL,
  brewery_id       BIGINT NOT NULL REFERENCES breweries (id) ON DELETE RESTRICT,
  style_id         BIGINT REFERENCES styles (id) ON DELETE RESTRICT,
  abv              NUMERIC(4, 2) NOT NULL CHECK (abv >= 0 AND abv <= 70),
  history          TEXT,
  serving_type     TEXT NOT NULL CHECK (serving_type IN ('draft', 'bottle')),
  status           TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'archived')),
  tap_number       SMALLINT CHECK (tap_number BETWEEN 1 AND 59),
  details_complete BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by       BIGINT REFERENCES staff_users (id) ON DELETE RESTRICT,

  CONSTRAINT beers_brewery_name_serving_key UNIQUE (brewery_id, name, serving_type),
  CONSTRAINT beers_tap_requires_available_draft
    CHECK (tap_number IS NULL OR (serving_type = 'draft' AND status = 'available')),
  CONSTRAINT beers_archived_at_matches_status
    CHECK ((status = 'archived') = (archived_at IS NOT NULL))
);

-- One tap holds one beer.
CREATE UNIQUE INDEX beers_tap_number_key ON beers (tap_number) WHERE tap_number IS NOT NULL;

CREATE INDEX beers_status_serving_idx ON beers (status, serving_type);
CREATE INDEX beers_style_idx ON beers (style_id);
CREATE INDEX beers_brewery_idx ON beers (brewery_id);
CREATE INDEX breweries_country_idx ON breweries (country_code);
CREATE INDEX beers_name_trgm_idx ON beers USING gin (name gin_trgm_ops);
CREATE INDEX breweries_name_trgm_idx ON breweries USING gin (name gin_trgm_ops);

CREATE TABLE beer_ingredients (
  beer_id       BIGINT NOT NULL REFERENCES beers (id) ON DELETE CASCADE,
  ingredient_id BIGINT NOT NULL REFERENCES ingredients (id) ON DELETE RESTRICT,
  PRIMARY KEY (beer_id, ingredient_id)
);

-- Down Migration

DROP TABLE beer_ingredients;
DROP TABLE beers;
DROP TABLE ingredients;
DROP TABLE styles;
DROP TABLE breweries;

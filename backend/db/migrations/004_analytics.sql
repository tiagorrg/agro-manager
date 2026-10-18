-- A01: one independently retained snapshot; source IDs deliberately have no core FKs.
CREATE SCHEMA analytics;

CREATE TABLE analytics.dim_fields (
  id text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE analytics.dim_crops (
  id text PRIMARY KEY,
  name text NOT NULL,
  code text NOT NULL
);

CREATE TABLE analytics.dim_seasons (
  id text PRIMARY KEY,
  name text NOT NULL,
  date_start date NOT NULL,
  date_end date NOT NULL,
  CHECK (date_start <= date_end)
);

CREATE TABLE analytics.dim_dates (
  date date PRIMARY KEY,
  year integer NOT NULL,
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  day integer NOT NULL CHECK (day BETWEEN 1 AND 31),
  CHECK (year = EXTRACT(YEAR FROM date)),
  CHECK (month = EXTRACT(MONTH FROM date)),
  CHECK (day = EXTRACT(DAY FROM date))
);

CREATE TABLE analytics.fact_harvests (
  harvest_id text PRIMARY KEY,
  planting_id text NOT NULL,
  field_id text NOT NULL REFERENCES analytics.dim_fields(id),
  crop_id text NOT NULL REFERENCES analytics.dim_crops(id),
  season_id text NOT NULL REFERENCES analytics.dim_seasons(id),
  harvest_date date NOT NULL REFERENCES analytics.dim_dates(date),
  gross_t numeric(16,4) NOT NULL CHECK (gross_t >= 0 AND gross_t <> 'NaN'::numeric),
  harvested_area numeric(16,4) NOT NULL CHECK (harvested_area > 0 AND harvested_area <> 'NaN'::numeric)
  -- NUMERIC(p,s) also rejects +/-Infinity, as in core.
  -- Planting area and planned yield are intentionally not additive harvest measures.
);

CREATE TABLE analytics.refresh_runs (
  id uuid PRIMARY KEY,
  completed_at timestamptz NOT NULL,
  facts_count integer NOT NULL CHECK (facts_count >= 0),
  gross_t numeric NOT NULL CHECK (gross_t >= 0 AND gross_t NOT IN ('NaN'::numeric, 'Infinity'::numeric))
);

CREATE INDEX fact_harvests_field_date_idx ON analytics.fact_harvests(field_id,harvest_date);
CREATE INDEX fact_harvests_crop_date_idx ON analytics.fact_harvests(crop_id,harvest_date);
CREATE INDEX fact_harvests_season_date_idx ON analytics.fact_harvests(season_id,harvest_date);
CREATE INDEX fact_harvests_date_idx ON analytics.fact_harvests(harvest_date);
CREATE INDEX fact_harvests_planting_idx ON analytics.fact_harvests(planting_id);
CREATE INDEX refresh_runs_completed_idx ON analytics.refresh_runs(completed_at DESC,id);

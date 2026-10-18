-- C02: normalized operational model. Cross-row business guards follow in C03.
CREATE SCHEMA core;

CREATE TABLE core.fields (
  id text PRIMARY KEY,
  name text NOT NULL,
  area numeric(16,4) NOT NULL CHECK (area > 0 AND area <> 'NaN'::numeric),
  cadastral_number text UNIQUE,
  coordinates jsonb
);

CREATE TABLE core.crops (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  code text NOT NULL UNIQUE,
  vegetation_period integer NOT NULL CHECK (vegetation_period > 0),
  planned_yield numeric(12,4) CHECK (planned_yield >= 0 AND planned_yield <> 'NaN'::numeric)
);

CREATE TABLE core.seasons (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  date_start date NOT NULL,
  date_end date NOT NULL,
  CHECK (date_start <= date_end)
);

CREATE TABLE core.plantings (
  id text PRIMARY KEY,
  field_id text NOT NULL REFERENCES core.fields(id) ON DELETE RESTRICT,
  season_id text NOT NULL REFERENCES core.seasons(id) ON DELETE RESTRICT,
  crop_id text NOT NULL REFERENCES core.crops(id) ON DELETE RESTRICT,
  area numeric(16,4) NOT NULL CHECK (area > 0 AND area <> 'NaN'::numeric),
  planned_yield numeric(12,4) CHECK (planned_yield >= 0 AND planned_yield <> 'NaN'::numeric),
  UNIQUE (field_id, season_id)
);

CREATE TABLE core.operation_types (
  code text PRIMARY KEY,
  name text NOT NULL UNIQUE
);
-- Fixed reference data is part of the schema, also available without demo seed.
INSERT INTO core.operation_types(code,name) VALUES
  ('Посев','Посев'), ('Обработка','Обработка'), ('Уборка','Уборка'),
  ('ВнесениеУдобрений','Внесение удобрений');

CREATE TABLE core.equipment (
  id text PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL,
  model text NOT NULL,
  reg_number text UNIQUE
);

CREATE TABLE core.operations (
  id text PRIMARY KEY,
  planting_id text NOT NULL REFERENCES core.plantings(id) ON DELETE RESTRICT,
  type_code text NOT NULL REFERENCES core.operation_types(code) ON DELETE RESTRICT,
  planned_date date NOT NULL,
  planned_time_start time(0),
  planned_time_end time(0),
  calendar_status text NOT NULL DEFAULT 'Запланировано'
    CHECK (calendar_status IN ('Запланировано','В процессе','Выполнено')),
  actual_date date,
  actual_time_start time(0),
  actual_time_end time(0),
  description text,
  CHECK ((planned_time_start IS NULL) = (planned_time_end IS NULL)),
  CHECK (planned_time_end >= planned_time_start),
  CHECK ((actual_time_start IS NULL) = (actual_time_end IS NULL)),
  CHECK (actual_time_end >= actual_time_start),
  CHECK (calendar_status <> 'Выполнено' OR actual_date IS NOT NULL)
);

CREATE TABLE core.operation_equipment (
  operation_id text NOT NULL REFERENCES core.operations(id) ON DELETE CASCADE,
  equipment_id text NOT NULL REFERENCES core.equipment(id) ON DELETE RESTRICT,
  PRIMARY KEY (operation_id, equipment_id)
);

CREATE TABLE core.harvests (
  id text PRIMARY KEY,
  planting_id text NOT NULL REFERENCES core.plantings(id) ON DELETE RESTRICT,
  date date NOT NULL,
  gross_t numeric(16,4) NOT NULL CHECK (gross_t >= 0 AND gross_t <> 'NaN'::numeric),
  harvested_area numeric(16,4) NOT NULL CHECK (harvested_area > 0 AND harvested_area <> 'NaN'::numeric),
  grain_quality text
);

CREATE TABLE core.operation_audit (
  id text PRIMARY KEY,
  -- Deliberately no FK: deleting an operation must retain its history.
  operation_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  before_snapshot jsonb,
  after_snapshot jsonb
);

CREATE INDEX plantings_season_idx ON core.plantings(season_id);
CREATE INDEX plantings_crop_idx ON core.plantings(crop_id);
CREATE INDEX operations_planting_date_idx ON core.operations(planting_id,planned_date);
CREATE INDEX operations_type_idx ON core.operations(type_code);
CREATE INDEX operations_planned_date_idx ON core.operations(planned_date);
CREATE INDEX operations_actual_date_idx ON core.operations(actual_date);
CREATE INDEX operation_equipment_equipment_idx ON core.operation_equipment(equipment_id);
CREATE INDEX harvests_planting_date_idx ON core.harvests(planting_id,date);
CREATE INDEX harvests_date_idx ON core.harvests(date);
CREATE INDEX operation_audit_operation_time_idx ON core.operation_audit(operation_id,changed_at);

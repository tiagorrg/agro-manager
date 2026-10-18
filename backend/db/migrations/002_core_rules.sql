-- All integrity checks run in the database, including raw SQL/XML writes.
-- Parent version writes are intentional: plain SELECT FOR UPDATE is insufficient
-- for old REPEATABLE READ snapshots. A conflicting version forces 40001 there;
-- at READ COMMITTED each VOLATILE query after the lock sees committed children.
-- Order for child writes: season -> field -> planting. UPDATE/DELETE may already
-- hold their target row; PostgreSQL deadlock detection aborts a participant.
-- Application callers retry the WHOLE SERIALIZABLE transaction (40001/40P01).

-- Prevent concurrent old writers during validation and trigger installation.
LOCK TABLE core.seasons,core.fields,core.plantings,core.operations,core.harvests IN SHARE ROW EXCLUSIVE MODE;

-- Validate existing C02 rows before installing guards; migrations are atomic.
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM core.plantings p JOIN core.fields f ON f.id=p.field_id
      WHERE p.area>f.area OR p.area<(SELECT COALESCE(sum(h.harvested_area),0)
        FROM core.harvests h WHERE h.planting_id=p.id))
    OR EXISTS(SELECT 1 FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id
      JOIN core.seasons s ON s.id=p.season_id WHERE h.date NOT BETWEEN s.date_start AND s.date_end)
    OR EXISTS(SELECT 1 FROM core.operations o JOIN core.plantings p ON p.id=o.planting_id
      JOIN core.seasons s ON s.id=p.season_id WHERE o.planned_date NOT BETWEEN s.date_start AND s.date_end
        OR o.actual_date NOT BETWEEN s.date_start AND s.date_end) THEN
    RAISE EXCEPTION 'Existing core rows violate domain rules' USING ERRCODE='23514';
  END IF;
END $$;

CREATE FUNCTION core.lock_planting_context(p_id text) RETURNS core.plantings
LANGUAGE plpgsql VOLATILE AS $$
DECLARE p core.plantings;
BEGIN
  SELECT * INTO p FROM core.plantings WHERE id=p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Planting % does not exist', p_id USING ERRCODE='23503';
  END IF;
  UPDATE core.seasons SET name=name WHERE id=p.season_id;
  UPDATE core.fields SET name=name WHERE id=p.field_id;
  UPDATE core.plantings SET planned_yield=planned_yield WHERE id=p_id RETURNING * INTO p;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Planting % does not exist', p_id USING ERRCODE='23503';
  END IF;
  RETURN p;
END $$;

CREATE FUNCTION core.guard_planting_write() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE field_area numeric;
BEGIN
  -- Report missing parents as FK failures even when another domain rule applies.
  PERFORM 1 FROM core.crops WHERE id=NEW.crop_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Crop does not exist' USING ERRCODE='23503'; END IF;
  UPDATE core.seasons SET name=name WHERE id=NEW.season_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Season does not exist' USING ERRCODE='23503'; END IF;
  UPDATE core.fields SET name=name WHERE id=NEW.field_id RETURNING area INTO field_area;
  IF NOT FOUND THEN RAISE EXCEPTION 'Field does not exist' USING ERRCODE='23503'; END IF;
  IF TG_OP='UPDATE' THEN
    IF NEW.field_id IS DISTINCT FROM OLD.field_id OR NEW.season_id IS DISTINCT FROM OLD.season_id THEN
      RAISE EXCEPTION 'Planting field and season are immutable' USING ERRCODE='23514';
    END IF;
    IF NEW.crop_id IS DISTINCT FROM OLD.crop_id AND
      (EXISTS(SELECT 1 FROM core.harvests WHERE planting_id=OLD.id) OR
       EXISTS(SELECT 1 FROM core.operations WHERE planting_id=OLD.id)) THEN
      RAISE EXCEPTION 'Cannot change crop with existing history' USING ERRCODE='23514';
    END IF;
  END IF;
  IF NEW.area>field_area THEN
    RAISE EXCEPTION 'Planting area exceeds field area' USING ERRCODE='23514';
  END IF;
  IF NEW.area<COALESCE((SELECT sum(harvested_area) FROM core.harvests WHERE planting_id=NEW.id),0) THEN
    RAISE EXCEPTION 'Planting area is below harvested area' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_planting_write BEFORE INSERT OR UPDATE OF field_id,season_id,crop_id,area
ON core.plantings FOR EACH ROW EXECUTE FUNCTION core.guard_planting_write();

CREATE FUNCTION core.guard_field_write() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  -- The owning UPDATE already locks/versions this field. Planting writes and all
  -- harvest writes must version this same row before checking their aggregates.
  IF EXISTS(SELECT 1 FROM core.plantings WHERE field_id=OLD.id AND area>NEW.area) THEN
    RAISE EXCEPTION 'Field area is below an existing planting area' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_field_write BEFORE UPDATE OF area ON core.fields
FOR EACH ROW EXECUTE FUNCTION core.guard_field_write();

CREATE FUNCTION core.guard_season_write() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  -- The owning UPDATE locks/versions the season before these VOLATILE reads.
  IF EXISTS(SELECT 1 FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id
      WHERE p.season_id=OLD.id AND h.date NOT BETWEEN NEW.date_start AND NEW.date_end)
    OR EXISTS(SELECT 1 FROM core.operations o JOIN core.plantings p ON p.id=o.planting_id
      WHERE p.season_id=OLD.id AND (o.planned_date NOT BETWEEN NEW.date_start AND NEW.date_end
        OR o.actual_date NOT BETWEEN NEW.date_start AND NEW.date_end)) THEN
    RAISE EXCEPTION 'Season dates exclude existing history' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_season_write BEFORE UPDATE OF date_start,date_end ON core.seasons
FOR EACH ROW EXECUTE FUNCTION core.guard_season_write();

CREATE FUNCTION core.guard_harvest_write() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE p core.plantings; s core.seasons; total numeric;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM core.lock_planting_context(OLD.planting_id);
    RETURN OLD;
  END IF;
  p:=core.lock_planting_context(NEW.planting_id);
  IF TG_OP='UPDATE' AND NEW.planting_id IS DISTINCT FROM OLD.planting_id THEN
    RAISE EXCEPTION 'Harvest planting is immutable' USING ERRCODE='23514';
  END IF;
  SELECT * INTO s FROM core.seasons WHERE id=p.season_id;
  IF NEW.date NOT BETWEEN s.date_start AND s.date_end THEN
    RAISE EXCEPTION 'Harvest date is outside the planting season' USING ERRCODE='23514';
  END IF;
  SELECT COALESCE(sum(harvested_area),0) INTO total FROM core.harvests
    WHERE planting_id=NEW.planting_id AND (TG_OP='INSERT' OR id<>OLD.id);
  IF total+NEW.harvested_area>p.area THEN
    RAISE EXCEPTION 'Harvested area exceeds planting area' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_harvest_write BEFORE INSERT OR UPDATE OR DELETE ON core.harvests
FOR EACH ROW EXECUTE FUNCTION core.guard_harvest_write();

CREATE FUNCTION core.guard_operation_write() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE p core.plantings; s core.seasons;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM core.lock_planting_context(OLD.planting_id);
    RETURN OLD;
  END IF;
  p:=core.lock_planting_context(NEW.planting_id);
  SELECT * INTO s FROM core.seasons WHERE id=p.season_id;
  IF NEW.planned_date NOT BETWEEN s.date_start AND s.date_end OR
     NEW.actual_date NOT BETWEEN s.date_start AND s.date_end THEN
    RAISE EXCEPTION 'Operation date is outside the planting season' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_operation_write BEFORE INSERT OR DELETE OR UPDATE OF planting_id,planned_date,actual_date
ON core.operations FOR EACH ROW EXECUTE FUNCTION core.guard_operation_write();

CREATE PROCEDURE core.register_harvest(p_id text,p_planting_id text,p_date date,p_mass_t numeric,p_area_ha numeric,p_quality text)
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area,grain_quality)
    VALUES(p_id,p_planting_id,p_date,p_mass_t,p_area_ha,p_quality);
END $$;

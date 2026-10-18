-- This is a SQL event log, not proof of a user identity. There may be several
-- events per UI action (operation change plus each equipment assignment).
CREATE FUNCTION core.operation_snapshot(p_operation core.operations) RETURNS jsonb
LANGUAGE sql VOLATILE AS $$
  SELECT to_jsonb(p_operation) || jsonb_build_object(
    'planting',to_jsonb(p),'field',to_jsonb(f),'season',to_jsonb(s),'crop',to_jsonb(c),
    'equipment',COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id)
      FROM core.operation_equipment oe JOIN core.equipment e ON e.id=oe.equipment_id
      WHERE oe.operation_id=p_operation.id),'[]'::jsonb))
  FROM core.plantings p JOIN core.fields f ON f.id=p.field_id
    JOIN core.seasons s ON s.id=p.season_id JOIN core.crops c ON c.id=p.crop_id
  WHERE p.id=p_operation.planting_id
$$;

CREATE FUNCTION core.audit_operation_change() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  INSERT INTO core.operation_audit(id,operation_id,action,before_snapshot,after_snapshot)
  VALUES(gen_random_uuid()::text,COALESCE(NEW.id,OLD.id),TG_OP,
    CASE WHEN TG_OP<>'INSERT' THEN core.operation_snapshot(OLD) END,
    CASE WHEN TG_OP<>'DELETE' THEN core.operation_snapshot(NEW) END);
  RETURN COALESCE(NEW,OLD);
END $$;
-- DELETE must capture assignments before the FK cascade removes them.
CREATE TRIGGER audit_operation_delete BEFORE DELETE ON core.operations
FOR EACH ROW EXECUTE FUNCTION core.audit_operation_change();
CREATE TRIGGER audit_operation_insert AFTER INSERT ON core.operations
FOR EACH ROW EXECUTE FUNCTION core.audit_operation_change();
CREATE TRIGGER audit_operation_change AFTER UPDATE ON core.operations
FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION core.audit_operation_change();

CREATE FUNCTION core.audit_operation_equipment_change() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE op core.operations; op_id text; before_state jsonb; after_state jsonb; items jsonb;
BEGIN
  -- Assignment changes version the operation to serialize complete snapshots,
  -- including at REPEATABLE READ. Equal-value UPDATE is not itself an audit event.
  FOR op_id IN SELECT DISTINCT value FROM unnest(ARRAY[
    CASE WHEN TG_OP<>'INSERT' THEN OLD.operation_id END,
    CASE WHEN TG_OP<>'DELETE' THEN NEW.operation_id END]) AS ids(value)
    WHERE value IS NOT NULL ORDER BY value LOOP
    UPDATE core.operations SET description=description WHERE id=op_id RETURNING * INTO op;
    -- During ON DELETE CASCADE the parent is already gone: do not fabricate UPDATE.
    IF NOT FOUND THEN CONTINUE; END IF;
    -- BEFORE INSERT also runs for ON CONFLICT DO NOTHING/UPDATE. The parent
    -- version lock makes an already committed conflicting assignment visible.
    -- Its actual UPDATE path, if any, will produce its own event.
    IF TG_OP='INSERT' AND EXISTS(SELECT 1 FROM core.operation_equipment
      WHERE operation_id=NEW.operation_id AND equipment_id=NEW.equipment_id) THEN
      CONTINUE;
    END IF;
    before_state:=core.operation_snapshot(op);
    items:=before_state->'equipment';
    IF TG_OP<>'INSERT' AND OLD.operation_id=op_id THEN
      SELECT COALESCE(jsonb_agg(value ORDER BY value->>'id'),'[]'::jsonb) INTO items
        FROM jsonb_array_elements(items) WHERE value->>'id'<>OLD.equipment_id;
    END IF;
    IF TG_OP<>'DELETE' AND NEW.operation_id=op_id THEN
      SELECT items || jsonb_build_array(to_jsonb(e)) INTO items FROM core.equipment e WHERE id=NEW.equipment_id;
      -- Leave absent-equipment handling to its FK (and roll back this event).
      IF items IS NULL THEN items:='[]'::jsonb; END IF;
    END IF;
    SELECT COALESCE(jsonb_agg(value ORDER BY value->>'id'),'[]'::jsonb) INTO items
      FROM jsonb_array_elements(items);
    after_state:=jsonb_set(before_state,'{equipment}',items);
    IF before_state IS DISTINCT FROM after_state THEN
      INSERT INTO core.operation_audit(id,operation_id,action,before_snapshot,after_snapshot)
        VALUES(gen_random_uuid()::text,op_id,'UPDATE',before_state,after_state);
    END IF;
  END LOOP;
  RETURN COALESCE(NEW,OLD);
END $$;
CREATE TRIGGER audit_operation_equipment_change BEFORE INSERT OR UPDATE OR DELETE
ON core.operation_equipment FOR EACH ROW EXECUTE FUNCTION core.audit_operation_equipment_change();

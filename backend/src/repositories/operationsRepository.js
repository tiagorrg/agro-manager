const { createUpdater } = require('./updateRecord');
const columns = {
  plantingId: 'planting_id',
  type: 'type_code',
  plannedDate: 'planned_date',
  plannedTimeStart: 'planned_time_start',
  plannedTimeEnd: 'planned_time_end',
  calendarStatus: 'calendar_status',
  actualDate: 'actual_date',
  actualTimeStart: 'actual_time_start',
  actualTimeEnd: 'actual_time_end',
  description: 'description',
};
const projection = `SELECT o.*,p.field_id,p.season_id,p.crop_id,p.area AS planting_area,p.planned_yield,
 c.name AS crop_name,c.code AS crop_code,c.vegetation_period,c.planned_yield AS crop_planned_yield,
 to_jsonb(f) AS field_record,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'type',e.type,'model',e.model,'reg_number',e.reg_number) ORDER BY e.id)
 FROM core.operation_equipment oe JOIN core.equipment e ON e.id=oe.equipment_id WHERE oe.operation_id=o.id),'[]'::jsonb) AS equipment_list
 FROM core.operations o JOIN core.plantings p ON p.id=o.planting_id
 JOIN core.crops c ON c.id=p.crop_id JOIN core.fields f ON f.id=p.field_id`;
async function list(client, filter = {}) {
  const names = {
    seasonId: 'p.season_id',
    fieldId: 'p.field_id',
    plantingId: 'o.planting_id',
    type: 'o.type_code',
    calendarStatus: 'o.calendar_status',
    status: `CASE WHEN o.calendar_status='Запланировано' THEN 'План' ELSE 'Факт' END`,
  };
  const keys = Object.keys(names).filter(k => filter[k] !== undefined);
  return (
    await client.query(
      `${projection}${keys.length ? ' WHERE ' + keys.map((k, i) => `${names[k]}=$${i + 1}`).join(' AND ') : ''} ORDER BY o.planned_date,o.id`,
      keys.map(k => filter[k]),
    )
  ).rows;
}
async function get(client, id) {
  return (
    (await client.query(`${projection} WHERE o.id=$1`, [id])).rows[0] || null
  );
}
async function create(client, input) {
  const keys = Object.keys(columns).filter(k => Object.hasOwn(input, k));
  await client.query(
    `INSERT INTO core.operations(id,${keys.map(k => columns[k]).join(',')}) VALUES ($1,${keys.map((k, i) => '$' + (i + 2)).join(',')})`,
    [input.id, ...keys.map(k => input[k])],
  );
  await replaceEquipment(client, input.id, input.equipmentIds || []);
  return get(client, input.id);
}
const updateRecord = createUpdater({ table: 'core.operations', columns, get });
async function update(client, id, patch) {
  const row = await updateRecord(client, id, patch);
  if (!row) return null;
  if (Object.hasOwn(patch, 'equipmentIds'))
    await replaceEquipment(client, id, patch.equipmentIds);
  return get(client, id);
}
async function replaceEquipment(client, id, equipmentIds) {
  // Triggers lock the operation and retain the before/after assignment audit.
  await client.query('SELECT id FROM core.operations WHERE id=$1 FOR UPDATE', [
    id,
  ]);
  await client.query(
    'DELETE FROM core.operation_equipment WHERE operation_id=$1 AND NOT (equipment_id=ANY($2::text[]))',
    [id, equipmentIds],
  );
  for (const equipmentId of [...equipmentIds].sort())
    await client.query(
      'INSERT INTO core.operation_equipment(operation_id,equipment_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [id, equipmentId],
    );
}
// Add one pair without replacing other equipment; shared with XML's final phase.
async function createAssignment(client, { operationId, equipmentId }) {
  return (await client.query(
    'INSERT INTO core.operation_equipment(operation_id,equipment_id) VALUES ($1,$2) RETURNING operation_id AS "operationId",equipment_id AS "equipmentId"',
    [operationId, equipmentId],
  )).rows[0];
}
async function getAssignment(client, { operationId, equipmentId }) {
  return (await client.query(
    'SELECT operation_id AS "operationId",equipment_id AS "equipmentId" FROM core.operation_equipment WHERE operation_id=$1 AND equipment_id=$2',
    [operationId, equipmentId],
  )).rows[0] || null;
}
async function getType(client, code) {
  return (await client.query('SELECT code,name FROM core.operation_types WHERE code=$1', [code])).rows[0] || null;
}
async function createType(client, { code, name }) {
  return (await client.query('INSERT INTO core.operation_types(code,name) VALUES ($1,$2) RETURNING code,name', [code, name])).rows[0];
}
async function remove(client, id) {
  return (
    (
      await client.query(
        'DELETE FROM core.operations WHERE id=$1 RETURNING id',
        [id],
      )
    ).rowCount > 0
  );
}
async function findDefaultPlanting(client, fieldId, seasonId) {
  return (
    await client.query(
      'SELECT id,crop_id FROM core.plantings WHERE field_id=$1 AND season_id=$2',
      [fieldId, seasonId],
    )
  ).rows;
}
module.exports = { list, get, create, update, remove, findDefaultPlanting, createAssignment, getAssignment, getType, createType };

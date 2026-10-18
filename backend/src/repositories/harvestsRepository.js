const { createUpdater } = require('./updateRecord');
const projection = `SELECT h.*,p.field_id,p.season_id,p.crop_id,p.area AS planting_area,p.planned_yield,
 c.name AS crop_name,c.code AS crop_code,c.vegetation_period,c.planned_yield AS crop_planned_yield,
 to_jsonb(f) AS field_record,h.gross_t*10/h.harvested_area AS yield
 FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id
 JOIN core.crops c ON c.id=p.crop_id JOIN core.fields f ON f.id=p.field_id`;
async function list(client, filter = {}) {
  const names = {
    seasonId: 'p.season_id',
    fieldId: 'p.field_id',
    plantingId: 'h.planting_id',
  };
  const keys = Object.keys(names).filter(k => filter[k] !== undefined);
  return (
    await client.query(
      `${projection}${keys.length ? ' WHERE ' + keys.map((k, i) => `${names[k]}=$${i + 1}`).join(' AND ') : ''} ORDER BY h.date,h.id`,
      keys.map(k => filter[k]),
    )
  ).rows;
}
async function get(client, id) {
  return (
    (await client.query(`${projection} WHERE h.id=$1`, [id])).rows[0] || null
  );
}
async function create(client, input) {
  await client.query(
    'CALL core.register_harvest($1::text,$2::text,$3::date,$4::numeric,$5::numeric,$6::text)',
    [
      input.id,
      input.plantingId,
      input.date,
      input.grossHarvest,
      input.harvestedArea,
      input.grainQuality ?? null,
    ],
  );
  return get(client, input.id);
}
const updateRecord = createUpdater({
  table: 'core.harvests',
  columns: {
    plantingId: 'planting_id',
    date: 'date',
    grossHarvest: 'gross_t',
    harvestedArea: 'harvested_area',
    grainQuality: 'grain_quality',
  },
  get,
});
async function update(client, id, patch) {
  return (await updateRecord(client, id, patch)) ? get(client, id) : null;
}
async function remove(client, id) {
  return (
    (
      await client.query('DELETE FROM core.harvests WHERE id=$1 RETURNING id', [
        id,
      ])
    ).rowCount > 0
  );
}
module.exports = { list, get, create, update, remove };

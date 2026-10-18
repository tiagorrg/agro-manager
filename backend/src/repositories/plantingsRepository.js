const { createUpdater } = require('./updateRecord');
// Column identifiers are a closed local map; every external value is bound.
const columns = {
  cropId: 'crop_id',
  area: 'area',
  plannedYield: 'planned_yield',
};
async function list(client, filter = {}) {
  return (
    await client.query(
      'SELECT * FROM core.plantings WHERE season_id=$1 AND ($2::text IS NULL OR field_id=$2) ORDER BY id',
      [filter.seasonId, filter.fieldId ?? null],
    )
  ).rows;
}
async function get(client, id) {
  return (
    (await client.query('SELECT * FROM core.plantings WHERE id=$1', [id]))
      .rows[0] || null
  );
}
async function create(client, input) {
  return (
    await client.query(
      'INSERT INTO core.plantings (id,field_id,season_id,crop_id,area,planned_yield) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [
        input.id,
        input.fieldId ?? null,
        input.seasonId ?? null,
        input.cropId ?? null,
        input.area ?? null,
        input.plannedYield ?? null,
      ],
    )
  ).rows[0];
}
const update = createUpdater({ table: 'core.plantings', columns, get });
async function remove(client, id) {
  return (
    (
      await client.query(
        'DELETE FROM core.plantings WHERE id=$1 RETURNING id',
        [id],
      )
    ).rowCount > 0
  );
}
module.exports = { list, get, create, update, remove };

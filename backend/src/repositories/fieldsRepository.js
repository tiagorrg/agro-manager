const { createUpdater } = require('./updateRecord');
// Column identifiers are a closed local map; every external value is bound.
const columns = {
  name: 'name',
  area: 'area',
  cadastralNumber: 'cadastral_number',
  coordinates: 'coordinates',
};
async function list(client, filter = {}) {
  return (await client.query('SELECT * FROM core.fields ORDER BY id', [])).rows;
}
async function get(client, id) {
  return (
    (await client.query('SELECT * FROM core.fields WHERE id=$1', [id]))
      .rows[0] || null
  );
}
async function create(client, input) {
  return (
    await client.query(
      'INSERT INTO core.fields (id,name,area,cadastral_number,coordinates) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [
        input.id,
        input.name ?? null,
        input.area ?? null,
        input.cadastralNumber ?? null,
        input.coordinates ?? null,
      ],
    )
  ).rows[0];
}
const update = createUpdater({ table: 'core.fields', columns, get });
async function remove(client, id) {
  return (
    (
      await client.query('DELETE FROM core.fields WHERE id=$1 RETURNING id', [
        id,
      ])
    ).rowCount > 0
  );
}
module.exports = { list, get, create, update, remove };

const projection = `SELECT f.*, p.id AS planting_id,p.season_id,p.crop_id,
 p.area AS planting_area,p.planned_yield,c.name AS crop_name
 FROM core.fields f LEFT JOIN core.plantings p ON p.field_id=f.id AND p.season_id=$1
 LEFT JOIN core.crops c ON c.id=p.crop_id`;
async function listForSeason(client, seasonId) {
  return (await client.query(`${projection} ORDER BY f.id`, [seasonId])).rows;
}
async function getForSeason(client, id, seasonId) {
  return (
    (await client.query(`${projection} WHERE f.id=$2`, [seasonId, id]))
      .rows[0] || null
  );
}
const operationsForPlanting = (client, plantingId) =>
  require('./operationsRepository').list(client, { plantingId });
const harvestsForPlanting = (client, plantingId) =>
  require('./harvestsRepository').list(client, { plantingId });
Object.assign(module.exports, {
  listForSeason,
  getForSeason,
  operationsForPlanting,
  harvestsForPlanting,
});

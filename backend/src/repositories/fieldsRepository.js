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
async function update(client, id, patch) {
  const keys = Object.keys(columns).filter(key => Object.hasOwn(patch, key));
  if (!keys.length) return get(client, id);
  const assignments = keys
    .map((key, index) => `${columns[key]}=$${index + 2}`)
    .join(',');
  return (
    (
      await client.query(
        `UPDATE core.fields SET ${assignments} WHERE id=$1 RETURNING *`,
        [id, ...keys.map(key => patch[key])],
      )
    ).rows[0] || null
  );
}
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
async function operationsForPlanting(client, plantingId) {
  return (
    await client.query(
      `SELECT o.*,p.field_id,p.season_id,p.crop_id,
 c.name AS crop_name,c.code AS crop_code,c.vegetation_period,c.planned_yield AS crop_planned_yield,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'type',e.type,'model',e.model,'reg_number',e.reg_number) ORDER BY e.id)
 FROM core.operation_equipment oe JOIN core.equipment e ON e.id=oe.equipment_id WHERE oe.operation_id=o.id),'[]'::jsonb) AS equipment_list
 FROM core.operations o JOIN core.plantings p ON p.id=o.planting_id JOIN core.crops c ON c.id=p.crop_id
 WHERE o.planting_id=$1 ORDER BY o.planned_date,o.id`,
      [plantingId],
    )
  ).rows;
}
async function harvestsForPlanting(client, plantingId) {
  return (
    await client.query(
      `SELECT h.*,p.field_id,p.season_id,p.crop_id,
 c.name AS crop_name,c.code AS crop_code,c.vegetation_period,c.planned_yield AS crop_planned_yield,
 h.gross_t*10/h.harvested_area AS yield
 FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id JOIN core.crops c ON c.id=p.crop_id
 WHERE h.planting_id=$1 ORDER BY h.date,h.id`,
      [plantingId],
    )
  ).rows;
}
Object.assign(module.exports, {
  listForSeason,
  getForSeason,
  operationsForPlanting,
  harvestsForPlanting,
});

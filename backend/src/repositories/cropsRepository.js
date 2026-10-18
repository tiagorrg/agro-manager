// Column identifiers are a closed local map; every external value is bound.
const columns = {
  name: 'name',
  code: 'code',
  vegetationPeriod: 'vegetation_period',
  plannedYield: 'planned_yield',
};
async function list(client, filter = {}) {
  return (await client.query('SELECT * FROM core.crops ORDER BY id', [])).rows;
}
async function get(client, id) {
  return (
    (await client.query('SELECT * FROM core.crops WHERE id=$1', [id]))
      .rows[0] || null
  );
}
async function create(client, input) {
  return (
    await client.query(
      'INSERT INTO core.crops (id,name,code,vegetation_period,planned_yield) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [
        input.id,
        input.name ?? null,
        input.code ?? null,
        input.vegetationPeriod ?? null,
        input.plannedYield ?? null,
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
        `UPDATE core.crops SET ${assignments} WHERE id=$1 RETURNING *`,
        [id, ...keys.map(key => patch[key])],
      )
    ).rows[0] || null
  );
}
async function remove(client, id) {
  return (
    (
      await client.query('DELETE FROM core.crops WHERE id=$1 RETURNING id', [
        id,
      ])
    ).rowCount > 0
  );
}
module.exports = { list, get, create, update, remove };

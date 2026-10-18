// Only repository-owned table/column identifiers belong here; request values
// remain bound parameters. Empty patches read the existing record unchanged.
function createUpdater({ table, columns, get }) {
  return async function update(client, id, patch) {
    const keys = Object.keys(columns).filter(key => Object.hasOwn(patch, key));
    if (!keys.length) return get(client, id);
    const assignments = keys
      .map((key, index) => `${columns[key]}=$${index + 2}`)
      .join(',');
    return (
      (
        await client.query(
          `UPDATE ${table} SET ${assignments} WHERE id=$1 RETURNING *`,
          [id, ...keys.map(key => patch[key])],
        )
      ).rows[0] || null
    );
  };
}
module.exports = { createUpdater };

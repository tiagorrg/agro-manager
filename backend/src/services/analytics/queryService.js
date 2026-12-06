const v = require('../core/validation');
const { asFiniteNumber } = require('../../presenters/numericDate');
const { toRefreshResult } = require('../../repositories/analyticsRepository');

// SQL identifiers/expressions come only from this private whitelist.
const DIMENSIONS = {
  field: { select: ['ff.id AS "fieldId"', 'ff.name AS "fieldName"'], group: ['ff.id', 'ff.name'] },
  crop: { select: ['c.id AS "cropId"', 'c.name AS "cropName"'], group: ['c.id', 'c.name'] },
  season: { select: ['s.id AS "seasonId"', 's.name AS "seasonName"'], group: ['s.id', 's.name'] },
  date: { select: ['d.date AS date'], group: ['d.date'] },
  month: { select: ["to_char(d.date,'YYYY-MM') AS month"], group: ["to_char(d.date,'YYYY-MM')"] },
};
const FILTERS = {
  fieldId: { column: 'f.field_id', table: 'dim_fields' },
  cropId: { column: 'f.crop_id', table: 'dim_crops' },
  seasonId: { column: 'f.season_id', table: 'dim_seasons' },
  dateFrom: { column: 'f.harvest_date', operator: '>=' },
  dateTo: { column: 'f.harvest_date', operator: '<=' },
};
const JOINS = `FROM analytics.fact_harvests f
  JOIN analytics.dim_fields ff ON ff.id=f.field_id
  JOIN analytics.dim_crops c ON c.id=f.crop_id
  JOIN analytics.dim_seasons s ON s.id=f.season_id
  JOIN analytics.dim_dates d ON d.date=f.harvest_date`;
const READ_OPTIONS = { isolation: 'REPEATABLE READ READ ONLY' };

function validateFilters(filters) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) throw v.invalid('Ожидается объект фильтров');
  for (const [key, value] of Object.entries(filters)) {
    if (!Object.hasOwn(FILTERS, key)) throw v.invalid('Неизвестный фильтр', { field: key });
    const valid = key === 'dateFrom' || key === 'dateTo' ? v.date(value)
      : v.text(value) && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
    if (!valid) throw v.invalid('Некорректный фильтр', { field: key });
  }
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    throw v.invalid('Дата начала периода позже окончания');
  }
}
function validateGrouping(groupBy) {
  if (!Array.isArray(groupBy) || new Set(groupBy).size !== groupBy.length ||
      groupBy.some((key) => typeof key !== 'string' || !Object.hasOwn(DIMENSIONS, key))) {
    throw v.invalid('Некорректная группировка', { field: 'groupBy' });
  }
}
async function readStatus(client) {
  const { rows } = await client.query(`SELECT id,completed_at,facts_count,gross_t FROM analytics.refresh_runs
    ORDER BY completed_at DESC,id DESC LIMIT 1`);
  return rows.length ? toRefreshResult(rows[0]) : null;
}
async function checkDimensions(client, filters, snapshot) {
  // With no facts there is no selectable nonempty snapshot. Absence still yields []
  // rather than manufacturing data or consulting the current operational catalogs.
  if (!snapshot || snapshot.factsCount === 0) return;
  for (const [key, value] of Object.entries(filters)) {
    const definition = FILTERS[key];
    if (definition.table) {
      const { rows } = await client.query(`SELECT id FROM analytics.${definition.table} WHERE id=$1`, [value]);
      if (!rows.length) throw v.notFound();
    }
  }
}
function where(filters) {
  const values = [];
  const clauses = Object.entries(filters).map(([key, value]) => {
    values.push(value);
    const definition = FILTERS[key];
    return `${definition.column} ${definition.operator || '='} $${values.length}`;
  });
  return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

/** Latest completed refresh, or null before the first successful refresh. */
async function getStatus(db) {
  return db.withTransaction(readStatus, READ_OPTIONS);
}
/** One whole snapshot: metadata, selected dimension existence, and aggregates. */
async function queryCube(db, { groupBy = [], filters = {} } = {}) {
  validateGrouping(groupBy);
  validateFilters(filters);
  return db.withTransaction(async (client) => {
    const snapshot = await readStatus(client);
    if (!snapshot) return { snapshot: null, rows: [] };
    await checkDimensions(client, filters, snapshot);
    const filter = where(filters);
    const select = groupBy.flatMap((key) => DIMENSIONS[key].select);
    const group = groupBy.flatMap((key) => DIMENSIONS[key].group);
    const { rows } = await client.query(`SELECT ${[...select,
      'sum(f.gross_t) AS "grossHarvest"', 'sum(f.harvested_area) AS "harvestedArea"',
      'sum(f.gross_t)*10/nullif(sum(f.harvested_area),0) AS yield'].join(',')}
      ${JOINS} ${filter.sql}
      ${group.length ? `GROUP BY ${group.join(',')}` : ''}
      HAVING count(*) > 0
      ${group.length ? `ORDER BY ${group.join(',')}` : ''}`, filter.values);
    return { snapshot, rows: rows.map((row) => ({ ...row,
      grossHarvest: asFiniteNumber(row.grossHarvest), harvestedArea: asFiniteNumber(row.harvestedArea),
      yield: row.yield === null ? null : asFiniteNumber(row.yield),
    })) };
  }, READ_OPTIONS);
}
/** Source harvest IDs and dimension labels as of the same completed snapshot. */
async function queryFacts(db, filters = {}) {
  validateFilters(filters);
  return db.withTransaction(async (client) => {
    const snapshot = await readStatus(client);
    if (!snapshot) return { snapshot: null, facts: [] };
    await checkDimensions(client, filters, snapshot);
    const filter = where(filters);
    const { rows } = await client.query(`SELECT f.harvest_id AS id,f.planting_id AS "plantingId",
      ff.id AS "fieldId",ff.name AS "fieldName",c.id AS "cropId",c.name AS "cropName",c.code AS "cropCode",
      s.id AS "seasonId",s.name AS "seasonName",f.harvest_date AS date,
      f.gross_t AS "grossHarvest",f.harvested_area AS "harvestedArea"
      ${JOINS} ${filter.sql} ORDER BY f.harvest_date,f.harvest_id`, filter.values);
    return { snapshot, facts: rows.map((row) => ({ ...row,
      grossHarvest: asFiniteNumber(row.grossHarvest), harvestedArea: asFiniteNumber(row.harvestedArea),
    })) };
  }, READ_OPTIONS);
}

module.exports = { getStatus, queryCube, queryFacts };

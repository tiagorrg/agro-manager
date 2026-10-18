// All methods receive the caller's transaction client. Never use the global pool here.
const REFRESH_LOCK_KEY = 1736021301;

async function tryRefreshLock(client) {
  return (await client.query('SELECT pg_try_advisory_xact_lock($1) AS acquired', [REFRESH_LOCK_KEY])).rows[0].acquired;
}

async function replaceSnapshot(client) {
  // DELETE preserves old row versions for active MVCC readers (TRUNCATE does not).
  await client.query('DELETE FROM analytics.fact_harvests');
  await client.query('DELETE FROM analytics.dim_fields');
  await client.query('DELETE FROM analytics.dim_crops');
  await client.query('DELETE FROM analytics.dim_seasons');
  await client.query('DELETE FROM analytics.dim_dates');
  await client.query('INSERT INTO analytics.dim_fields(id,name) SELECT id,name FROM core.fields');
  await client.query('INSERT INTO analytics.dim_crops(id,name,code) SELECT id,name,code FROM core.crops');
  await client.query(`INSERT INTO analytics.dim_seasons(id,name,date_start,date_end)
    SELECT id,name,date_start,date_end FROM core.seasons`);
  await client.query(`INSERT INTO analytics.dim_dates(date,year,month,day)
    SELECT DISTINCT date,EXTRACT(YEAR FROM date)::int,EXTRACT(MONTH FROM date)::int,EXTRACT(DAY FROM date)::int
    FROM core.harvests`);
  await client.query(`INSERT INTO analytics.fact_harvests
    (harvest_id,planting_id,field_id,crop_id,season_id,harvest_date,gross_t,harvested_area)
    SELECT h.id,h.planting_id,p.field_id,p.crop_id,p.season_id,h.date,h.gross_t,h.harvested_area
    FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id`);
}

function toRefreshResult(row) {
  return {
    id: row.id,
    completedAt: row.completed_at.toISOString(),
    factsCount: row.facts_count,
    grossHarvest: Number(row.gross_t),
  };
}

async function recordRefresh(client, id) {
  const result = await client.query(`INSERT INTO analytics.refresh_runs(id,completed_at,facts_count,gross_t)
    SELECT $1,clock_timestamp(),count(*)::int,coalesce(sum(gross_t),0)
    FROM analytics.fact_harvests RETURNING id,completed_at,facts_count,gross_t`, [id]);
  return toRefreshResult(result.rows[0]);
}

module.exports = { tryRefreshLock, replaceSnapshot, recordRefresh, toRefreshResult };

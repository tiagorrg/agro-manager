const assert = require('node:assert/strict');
const { test, before, beforeEach, after } = require('node:test');
const { resetTestDatabase, closeTestDatabase } = require('./helpers/testDatabase');
const { seedLegacy } = require('../src/db/legacySeed');
const manifest = require('../db/seeds/legacy-manifest.json');

let db, refreshAnalytics;
before(() => { ({ refreshAnalytics } = require('../src/services/analytics/refreshService')); });
beforeEach(async () => { db = await resetTestDatabase(); });
after(closeTestDatabase);
const seed = () => db.withTransaction((client) => seedLegacy(client, manifest), { isolation: 'SERIALIZABLE' });
const tables = ['dim_fields', 'dim_crops', 'dim_seasons', 'dim_dates', 'fact_harvests', 'refresh_runs'];
async function snapshot(client = db) {
  const result = {};
  for (const table of tables) {
    result[table] = (await client.query(`SELECT * FROM analytics.${table} ORDER BY 1`)).rows;
  }
  return result;
}
const totals = async (client = db) => (await client.query(
  'SELECT count(*)::int AS n, coalesce(sum(gross_t),0)::text AS gross FROM analytics.fact_harvests',
)).rows[0];

// Test-only interception pauses real SQL on the same checked-out transaction client.
// Production has no test hooks; every SQL statement still executes against PostgreSQL.
function intercept(afterQuery) {
  return { withTransaction: (fn, options) => db.withTransaction((client) => fn({
    query: async (sql, values) => {
      const result = await client.query(sql, values);
      await afterQuery(sql, result, client);
      return result;
    },
  }), options) };
}
function gate(pattern) {
  const reached = Promise.withResolvers();
  const resume = Promise.withResolvers();
  let used = false;
  return {
    reached: reached.promise, release: resume.resolve,
    database: intercept(async (sql) => {
      if (!used && pattern.test(sql)) {
        used = true;
        reached.resolve();
        await resume.promise;
      }
    }),
  };
}

test('canonical seed produces 40 facts with exact source IDs and dimensions; repeat replaces without duplicates', async () => {
  await seed();
  const first = await refreshAnalytics(db);
  assert.equal(first.factsCount, 40);
  assert.equal(typeof first.id, 'string');
  assert.equal(typeof first.completedAt, 'string');
  assert.ok(Number.isFinite(Date.parse(first.completedAt)));
  assert.equal(first.grossHarvest, Number((await db.query('SELECT sum(gross_t) AS gross FROM core.harvests')).rows[0].gross));
  const expected = (await db.query(`SELECT h.id AS harvest_id, h.planting_id, p.field_id, p.crop_id,
    p.season_id, h.date AS harvest_date, h.gross_t, h.harvested_area
    FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id ORDER BY h.id`)).rows;
  assert.deepEqual((await db.query('SELECT * FROM analytics.fact_harvests ORDER BY harvest_id')).rows, expected);
  assert.deepEqual((await db.query('SELECT * FROM analytics.dim_seasons ORDER BY id')).rows,
    (await db.query('SELECT * FROM core.seasons ORDER BY id')).rows);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM analytics.fact_harvests f
    JOIN analytics.dim_fields ff ON ff.id=f.field_id JOIN analytics.dim_crops c ON c.id=f.crop_id
    JOIN analytics.dim_seasons s ON s.id=f.season_id JOIN analytics.dim_dates d ON d.date=f.harvest_date`)).rows[0].n, 40);
  const before = await snapshot();
  const second = await refreshAnalytics(db);
  assert.equal(second.factsCount, 40);
  assert.equal(second.grossHarvest, first.grossHarvest);
  assert.notEqual(second.id, first.id);
  const after = await snapshot();
  for (const table of tables.filter((name) => name !== 'refresh_runs')) assert.deepEqual(after[table], before[table]);
  assert.equal(after.refresh_runs.length, 2);
});

test('two harvests of one planting stay separate, with explicit winter season and real calendar dates', async () => {
  await seed();
  await db.query("UPDATE core.harvests SET harvested_area=harvested_area/2 WHERE id='h1'");
  await db.query(`INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area)
    SELECT 'second',planting_id,'2024-10-05',0,harvested_area FROM core.harvests WHERE id='h1'`);
  const result = await refreshAnalytics(db);
  assert.equal(result.factsCount, 41);
  const fact = (await db.query("SELECT * FROM analytics.fact_harvests WHERE harvest_id='second'")).rows[0];
  assert.equal(fact.season_id, 'season2025');
  assert.equal(fact.harvest_date, '2024-10-05');
  assert.equal(Number(fact.gross_t), 0);
  assert.deepEqual((await db.query("SELECT * FROM analytics.dim_dates WHERE date='2024-10-05'")).rows[0],
    { date: '2024-10-05', year: 2024, month: 10, day: 5 });
  assert.equal((await db.query('SELECT count(*)::int AS n FROM analytics.fact_harvests WHERE planting_id=$1', [fact.planting_id])).rows[0].n, 2);
  assert.equal(Object.hasOwn(fact, 'planned_yield'), false);
  assert.equal(Object.hasOwn(fact, 'area'), false);
});

test('corrections and source deletes appear only after explicit refresh, including dimension deletion', async () => {
  await seed();
  await refreshAnalytics(db);
  const old = await snapshot();
  await db.query("UPDATE core.harvests SET gross_t=123 WHERE id='h1'");
  await db.query("UPDATE core.fields SET name='Новое имя' WHERE id='field1'");
  await db.query("DELETE FROM core.harvests WHERE id='h2'");
  assert.deepEqual(await snapshot(), old);
  const result = await refreshAnalytics(db);
  assert.equal(result.factsCount, 39);
  assert.equal(result.grossHarvest, Number((await db.query('SELECT sum(gross_t) AS gross FROM core.harvests')).rows[0].gross));
  assert.equal((await db.query("SELECT name FROM analytics.dim_fields WHERE id='field1'")).rows[0].name, 'Новое имя');
  const updated = await snapshot();
  await db.withTransaction(async (client) => {
    await client.query('DELETE FROM core.harvests');
    await client.query('DELETE FROM core.operations');
    await client.query('DELETE FROM core.plantings');
    await client.query('DELETE FROM core.fields');
    await client.query('DELETE FROM core.crops');
    await client.query('DELETE FROM core.seasons');
  });
  assert.deepEqual(await snapshot(), updated);
  const empty = await refreshAnalytics(db);
  assert.equal(empty.factsCount, 0);
  assert.equal(empty.grossHarvest, 0);
  const emptied = await snapshot();
  for (const table of tables.filter((name) => name !== 'refresh_runs')) assert.deepEqual(emptied[table], []);
  assert.equal(emptied.refresh_runs.length, 3);
});

test('failed refresh keeps old facts and metadata', async () => {
  await seed();
  await refreshAnalytics(db);
  const beforeSnapshot = await snapshot();
  const refreshRunCountBefore = beforeSnapshot.refresh_runs.length;
  await db.query("UPDATE core.harvests SET gross_t=123 WHERE id='h1'");
  // Error occurs during loading, after DELETE of every old fact/dimension.
  await db.query(`CREATE FUNCTION analytics.reject_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'snapshot write failure'; END $$;
    CREATE TRIGGER reject_snapshot BEFORE INSERT ON analytics.fact_harvests
    FOR EACH ROW EXECUTE FUNCTION analytics.reject_snapshot()`);
  await assert.rejects(() => refreshAnalytics(db), { code: 'P0001' });
  const afterFailure = await snapshot();
  const refreshRunCountAfter = afterFailure.refresh_runs.length;
  assert.deepEqual(afterFailure, beforeSnapshot);
  assert.equal(refreshRunCountAfter, refreshRunCountBefore);
  await db.query('DROP TRIGGER reject_snapshot ON analytics.fact_harvests');
  assert.equal((await refreshAnalytics(db)).factsCount, 40); // rollback released refresh lock
});

test('error after writing completion metadata rolls back the new run and snapshot together', async () => {
  await seed();
  await refreshAnalytics(db);
  const old = await snapshot();
  await db.query("DELETE FROM core.harvests WHERE id='h1'");
  const failing = intercept(async (sql) => {
    if (/INSERT INTO analytics.refresh_runs/.test(sql)) throw new Error('failure before commit');
  });
  await assert.rejects(() => refreshAnalytics(failing), /failure before commit/);
  assert.deepEqual(await snapshot(), old);
});

test('empty successful refresh records zero totals while an uninitialized snapshot has no run', async () => {
  const before = await snapshot();
  for (const table of tables) assert.deepEqual(before[table], []);
  const result = await refreshAnalytics(db);
  assert.equal(result.factsCount, 0);
  assert.equal(result.grossHarvest, 0);
  assert.equal((await snapshot()).refresh_runs.length, 1);
});

test('concurrent refresh fails fast with 409 while one refresh owns the transaction lock', { timeout: 15000 }, async () => {
  await seed();
  const paused = gate(/DELETE FROM analytics.fact_harvests/);
  const running = refreshAnalytics(paused.database);
  try {
    await paused.reached;
    await assert.rejects(() => refreshAnalytics(db), { status: 409, code: 'ANALYTICS_REFRESH_RUNNING' });
    assert.equal((await totals()).n, 0);
  } finally { paused.release(); await running; }
  assert.equal((await totals()).n, 40);
  assert.equal((await snapshot()).refresh_runs.length, 1);
});

test('old repeatable-read reader keeps complete old snapshot during replacement and after commit', { timeout: 15000 }, async () => {
  await seed();
  await refreshAnalytics(db);
  const reader = await db.pool.connect();
  let running, paused;
  try {
    await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const old = await snapshot(reader);
    await db.query("DELETE FROM core.harvests WHERE id='h1'");
    paused = gate(/DELETE FROM analytics.dim_dates/);
    running = refreshAnalytics(paused.database);
    await paused.reached;
    assert.deepEqual(await snapshot(reader), old);
    assert.deepEqual(await snapshot(), old); // ordinary reader also sees only committed rows
    paused.release();
    await running;
    assert.deepEqual(await snapshot(reader), old);
    assert.equal((await totals()).n, 39);
    await reader.query('COMMIT');
    assert.equal((await totals(reader)).n, 39);
  } finally {
    paused?.release();
    if (running) await running;
    await reader.query('ROLLBACK');
    reader.release();
  }
});

test('source changes during dimension loading cannot mix versions in one refresh', { timeout: 15000 }, async () => {
  await seed();
  const oldSource = (await db.query("SELECT gross_t FROM core.harvests WHERE id='h1'")).rows[0];
  const oldName = (await db.query("SELECT name FROM core.fields WHERE id='field1'")).rows[0].name;
  const paused = gate(/INSERT INTO analytics.dim_fields/);
  const running = refreshAnalytics(paused.database);
  try {
    await paused.reached;
    await db.withTransaction(async (client) => {
      await client.query("UPDATE core.fields SET name='Изменено во время загрузки' WHERE id='field1'");
      await client.query("UPDATE core.harvests SET gross_t=123 WHERE id='h1'");
      await client.query("DELETE FROM core.harvests WHERE id='h2'");
    });
  } finally { paused.release(); await running; }
  assert.equal((await totals()).n, 40);
  assert.deepEqual((await db.query("SELECT gross_t FROM analytics.fact_harvests WHERE harvest_id='h1'")).rows[0], oldSource);
  assert.equal((await db.query("SELECT name FROM analytics.dim_fields WHERE id='field1'")).rows[0].name, oldName);
  assert.equal((await refreshAnalytics(db)).factsCount, 39);
  assert.equal(Number((await db.query("SELECT gross_t FROM analytics.fact_harvests WHERE harvest_id='h1'")).rows[0].gross_t), 123);
});

test('completedAt is recorded at end of loading and uses the same transaction client', async () => {
  await seed();
  let endOfLoad;
  const observed = intercept(async (sql, result, client) => {
    if (/INSERT INTO analytics.fact_harvests/.test(sql)) {
      await client.query('SELECT pg_sleep(0.03)');
      endOfLoad = (await client.query('SELECT clock_timestamp() AS time')).rows[0].time;
    }
  });
  const result = await refreshAnalytics(observed);
  assert.ok(endOfLoad instanceof Date);
  assert.ok(Date.parse(result.completedAt) >= endOfLoad.getTime());
  const persisted = (await db.query('SELECT * FROM analytics.refresh_runs WHERE id=$1', [result.id])).rows[0];
  assert.equal(persisted.completed_at.toISOString(), result.completedAt);
  assert.equal(persisted.facts_count, result.factsCount);
  assert.equal(Number(persisted.gross_t), result.grossHarvest);
});

test('snapshot schema rejects invalid finite measures and orphan dimensions', async () => {
  await seed();
  await refreshAnalytics(db);
  for (const [column, value] of [['gross_t', '-1'], ['gross_t', 'NaN'], ['gross_t', 'Infinity'],
    ['harvested_area', '0'], ['harvested_area', '-1'], ['harvested_area', 'NaN'], ['harvested_area', '-Infinity']]) {
    await assert.rejects(() => db.query(`UPDATE analytics.fact_harvests SET ${column}=$1 WHERE harvest_id='h1'`, [value]),
      (error) => ['23514', '22003'].includes(error.code));
  }
  await assert.rejects(() => db.query("UPDATE analytics.fact_harvests SET season_id='missing' WHERE harvest_id='h1'"), { code: '23503' });
  const names = (await db.query("SELECT tablename FROM pg_tables WHERE schemaname='analytics' ORDER BY tablename")).rows.map((row) => row.tablename);
  assert.deepEqual(names, [...tables].sort());
});

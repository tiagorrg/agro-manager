const assert = require('node:assert/strict');
const { test, before, beforeEach, afterEach, after } = require('node:test');
const { resetTestDatabase, startTestApp, closeTestDatabase } = require('./helpers/testDatabase');
const { seedLegacy } = require('../src/db/legacySeed');
const manifest = require('../db/seeds/legacy-manifest.json');
const { refreshAnalytics } = require('../src/services/analytics/refreshService');
let db, app, queryCube, queryFacts, getStatus;
before(() => { ({ queryCube, queryFacts, getStatus } = require('../src/services/analytics/queryService')); });
beforeEach(async () => { db = await resetTestDatabase(); });
afterEach(async () => { if (app) await app.close(); app = undefined; });
after(closeTestDatabase);
async function fixture() {
  await db.query(`INSERT INTO core.fields(id,name,area) VALUES ('f1','Поле 1',100),('f2','Поле 2',100),('empty','Пар',20);
    INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('w','Пшеница','W',200),('r','Рожь','R',180);
    INSERT INTO core.seasons VALUES ('winter','Озимые 2026','2025-09-01','2026-12-31'),('old','2025','2024-09-01','2025-08-31');
    INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES
    ('p1','f1','winter','w',100),('p2','f2','winter','w',100),('po','f1','old','r',100);
    INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES
    ('h1','p1','2025-10-01',10,2),('h2','p2','2026-10-02',20,8),('ho','po','2025-07-01',12,4);`);
  return refreshAnalytics(db);
}
const cube = (groupBy = [], filters = {}, database = db) => queryCube(database, { groupBy, filters });
const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
async function request(path, method = 'GET', input) {
  const response = await fetch(app.url + path, { method, headers: { 'Content-Type': 'application/json' },
    body: input === undefined ? undefined : JSON.stringify(input) });
  return { status: response.status, body: await response.json() };
}

test('cube yield is weighted by harvested area', async () => {
  await fixture();
  const result = await cube([], { seasonId: 'winter' });
  assert.equal(result.rows[0].grossHarvest, 30);
  assert.equal(result.rows[0].harvestedArea, 10);
  assert.equal(result.rows[0].yield, 30);
  assert.deepEqual(Object.keys(result.rows[0]).sort(), ['grossHarvest', 'harvestedArea', 'yield']);
});
test('field to crop to farm consolidation, slices, drilldown and pivot cells agree', async () => {
  const snapshot = await fixture();
  const fields = await cube(['field', 'crop', 'season']);
  const crops = await cube(['crop']);
  const farm = await cube();
  assert.equal(total(fields.rows, 'grossHarvest'), 42);
  assert.equal(total(crops.rows, 'grossHarvest'), farm.rows[0].grossHarvest);
  assert.equal(total(fields.rows, 'harvestedArea'), farm.rows[0].harvestedArea);
  for (const row of fields.rows) {
    const detail = await queryFacts(db, { fieldId: row.fieldId, cropId: row.cropId, seasonId: row.seasonId });
    assert.deepEqual(detail.snapshot, snapshot);
    assert.equal(total(detail.facts, 'grossHarvest'), row.grossHarvest);
    assert.equal(total(detail.facts, 'harvestedArea'), row.harvestedArea);
    assert.equal(detail.facts[0].fieldName, row.fieldName);
  }
  const cells = (result) => result.rows.map((row) => [row.seasonId, row.cropId, row.grossHarvest, row.harvestedArea, row.yield]).sort();
  assert.deepEqual(cells(await cube(['season', 'crop'])), cells(await cube(['crop', 'season'])));
  assert.equal((await cube(['crop'], { cropId: 'r' })).rows[0].grossHarvest, 12);
  assert.equal((await cube([], { fieldId: 'f1', seasonId: 'winter' })).rows[0].grossHarvest, 10);
});
test('multiple harvests of one planting remain separate and roll up once each', async () => {
  await fixture();
  await db.query("INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('h3','p1','2026-09-01',20,8)");
  await refreshAnalytics(db);
  const filters = { fieldId: 'f1', seasonId: 'winter' };
  const facts = (await queryFacts(db, filters)).facts;
  assert.deepEqual(facts.map((r) => r.id).sort(), ['h1', 'h3']);
  assert.ok(facts.every((r) => r.plantingId === 'p1'));
  assert.deepEqual((await cube([], filters)).rows, [{ grossHarvest: 30, harvestedArea: 10, yield: 30 }]);
});
test('calendar date and year-month differ from explicit winter season; date filters inclusive', async () => {
  await fixture();
  const winter = await queryFacts(db, { seasonId: 'winter' });
  assert.equal(winter.facts.length, 2);
  assert.equal(winter.facts[0].date, '2025-10-01');
  assert.equal(winter.facts[0].seasonName, 'Озимые 2026');
  assert.deepEqual((await cube(['month'], { seasonId: 'winter' })).rows.map((r) => r.month), ['2025-10', '2026-10']);
  assert.deepEqual((await cube(['date'], { dateFrom: '2025-10-01', dateTo: '2025-10-01' })).rows.map((r) => r.date), ['2025-10-01']);
  assert.equal((await queryFacts(db, { dateFrom: '2026-10-02', dateTo: '2026-10-02' })).facts.length, 1);
});
test('recorded zero mass has zero yield, while missing facts have no synthetic row', async () => {
  await fixture();
  await db.query("UPDATE core.harvests SET gross_t=0 WHERE id='h1'");
  await refreshAnalytics(db);
  assert.equal((await cube([], { fieldId: 'f1', seasonId: 'winter' })).rows[0].yield, 0);
  assert.deepEqual((await cube([], { fieldId: 'empty' })).rows, []);
  assert.deepEqual((await cube([], { dateFrom: '2027-01-01' })).rows, []);
});
test('uninitialized and completed empty snapshots have distinct metadata and empty rows', async () => {
  assert.equal(await getStatus(db), null);
  assert.deepEqual(await cube(), { snapshot: null, rows: [] });
  assert.deepEqual(await queryFacts(db, { fieldId: 'unknown' }), { snapshot: null, facts: [] });
  const snapshot = await refreshAnalytics(db);
  assert.equal(snapshot.factsCount, 0);
  assert.equal(snapshot.grossHarvest, 0);
  assert.deepEqual(await cube(), { snapshot, rows: [] });
  assert.deepEqual(await queryFacts(db), { snapshot, facts: [] });
  assert.deepEqual(await getStatus(db), snapshot);
});
test('unknown dimensions resolve against snapshot catalogs, not mutable core or fact presence', async () => {
  await fixture();
  for (const key of ['fieldId', 'cropId', 'seasonId']) {
    await assert.rejects(() => cube([], { [key]: 'missing' }), { status: 404, code: 'NOT_FOUND' });
    await assert.rejects(() => queryFacts(db, { [key]: 'missing' }), { status: 404, code: 'NOT_FOUND' });
  }
  await db.query("DELETE FROM core.fields WHERE id='empty'");
  assert.deepEqual((await cube([], { fieldId: 'empty' })).rows, []);
});
test('strict grouping, filter types, calendar dates and intervals are rejected before SQL', async () => {
  const noSql = { withTransaction() { throw new Error('validation reached DB'); } };
  for (const groupBy of [['field);DROP SCHEMA analytics CASCADE;--'], ['field', 'field'], ['toString'], [''], 'crop', null]) {
    await assert.rejects(() => queryCube(noSql, { groupBy }), { status: 400, code: 'INVALID_REQUEST' });
  }
  for (const filters of [{ unknown: 'x' }, { cropId: [] }, { seasonId: {} }, { fieldId: '' },
    { fieldId: ' x ' }, { fieldId: 'x\u0000' }, { dateFrom: '2026-02-30' }, { dateTo: '2026-2-01' },
    { dateFrom: '0000-01-01' }, { dateFrom: '2026-01-02', dateTo: '2026-01-01' }, null]) {
    await assert.rejects(() => queryCube(noSql, { filters }), { status: 400, code: 'INVALID_REQUEST' });
    await assert.rejects(() => queryFacts(noSql, filters), { status: 400, code: 'INVALID_REQUEST' });
  }
});
test('ID values are bound parameters, including quotes and SQL-shaped text', async () => {
  await fixture();
  const id = "x' OR true; --";
  await db.query('INSERT INTO core.fields(id,name,area) VALUES ($1,$2,10)', [id, 'Quoted ID']);
  await refreshAnalytics(db);
  assert.deepEqual((await cube([], { fieldId: id })).rows, []);
  assert.equal((await cube()).rows[0].grossHarvest, 42);
});
test('cube/facts match canonical core totals at refresh, and remain stale until next refresh', async () => {
  await db.withTransaction((client) => seedLegacy(client, manifest));
  const snapshot = await refreshAnalytics(db);
  const source = (await db.query('SELECT sum(gross_t) AS mass, sum(harvested_area) AS area, count(*)::int AS count FROM core.harvests')).rows[0];
  const original = await cube();
  assert.deepEqual(original.snapshot, snapshot);
  assert.equal(original.rows[0].grossHarvest, Number(source.mass));
  assert.equal(original.rows[0].harvestedArea, Number(source.area));
  const facts = await queryFacts(db);
  assert.equal(facts.facts.length, source.count);
  // HTTP numbers may accumulate binary rounding; compare the stored four-place units.
  const exactTotal = (key) => Number(facts.facts.reduce((sum, row) =>
    sum + BigInt(Math.round(row[key] * 10000)), 0n)) / 10000;
  assert.equal(exactTotal('grossHarvest'), Number(source.mass));
  assert.equal(exactTotal('harvestedArea'), Number(source.area));
  await db.query("UPDATE core.harvests SET gross_t=123 WHERE id='h1'");
  await db.query("UPDATE core.fields SET name='Changed' WHERE id='field1'");
  await db.query("DELETE FROM core.harvests WHERE id='h2'");
  assert.deepEqual(await cube(), original);
  assert.deepEqual(await queryFacts(db), facts);
  assert.deepEqual(await getStatus(db), snapshot);
  const next = await refreshAnalytics(db);
  assert.notEqual(next.id, snapshot.id);
  assert.notEqual((await cube()).rows[0].grossHarvest, original.rows[0].grossHarvest);
  assert.equal((await queryFacts(db, { fieldId: 'field1' })).facts[0].fieldName, 'Changed');
});

// Gate an actual transaction after its metadata SELECT; a concurrent refresh
// commits before facts/dimensions SELECT. This detects accidental READ COMMITTED.
for (const kind of ['cube', 'facts']) test(`${kind} metadata and rows share one read-only repeatable-read snapshot`, { timeout: 15000 }, async () => {
  const old = await fixture();
  const reached = Promise.withResolvers(), resume = Promise.withResolvers();
  const optionsSeen = [];
  const observed = { withTransaction: (fn, options) => {
    optionsSeen.push(options);
    return db.withTransaction((client) => fn({ query: async (sql, values) => {
      const result = await client.query(sql, values);
      if (/FROM analytics.refresh_runs/.test(sql)) {
        assert.equal((await client.query('SHOW transaction_isolation')).rows[0].transaction_isolation, 'repeatable read');
        assert.equal((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only, 'on');
        reached.resolve(); await resume.promise;
      }
      return result;
    } }), options);
  } };
  const pending = kind === 'cube' ? cube(['field'], {}, observed) : queryFacts(observed);
  try {
    await reached.promise;
    await db.query("UPDATE core.harvests SET gross_t=99 WHERE id='h1'");
    await db.query("UPDATE core.fields SET name='new version' WHERE id='f1'");
    const fresh = await refreshAnalytics(db);
    assert.notEqual(fresh.id, old.id);
  } finally { resume.resolve(); }
  const result = await pending;
  assert.deepEqual(result.snapshot, old);
  assert.equal(total(kind === 'cube' ? result.rows : result.facts, 'grossHarvest'), 42);
  assert.equal((kind === 'cube' ? result.rows : result.facts).find((r) => r.fieldId === 'f1').fieldName, 'Поле 1');
  assert.deepEqual(optionsSeen, [{ isolation: 'REPEATABLE READ READ ONLY' }]);
  assert.equal((await cube()).rows[0].grossHarvest, 131);
});
test('HTTP status, refresh, cube and facts expose success and strict 400/404 errors', async () => {
  app = await startTestApp({ db });
  assert.deepEqual(await request('/analytics/status'), { status: 200, body: null });
  assert.deepEqual((await request('/analytics/cube')).body, { snapshot: null, rows: [] });
  const empty = await request('/analytics/refresh', 'POST');
  assert.equal(empty.status, 200);
  assert.equal(empty.body.factsCount, 0);
  const snap = await fixture();
  assert.deepEqual((await request('/analytics/status')).body, snap);
  const result = await request('/analytics/cube?groupBy=season%2Ccrop&seasonId=winter');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.rows[0], { seasonId: 'winter', seasonName: 'Озимые 2026', cropId: 'w', cropName: 'Пшеница', grossHarvest: 30, harvestedArea: 10, yield: 30 });
  const facts = await request('/analytics/facts?fieldId=f1&cropId=w&seasonId=winter');
  assert.equal(facts.status, 200);
  assert.deepEqual(facts.body.facts[0], { id: 'h1', plantingId: 'p1', fieldId: 'f1', fieldName: 'Поле 1', cropId: 'w', cropName: 'Пшеница', cropCode: 'W', seasonId: 'winter', seasonName: 'Озимые 2026', date: '2025-10-01', grossHarvest: 10, harvestedArea: 2 });
  for (const query of ['groupBy=field%3BDROP', 'groupBy=', 'groupBy=crop,crop', 'groupBy=crop&groupBy=season',
    'fieldId=f1&fieldId=f2', 'seasonId=', 'dateFrom=2026-02-30', 'dateFrom=2026-01-02&dateTo=2026-01-01', 'unknown=x', 'fieldId[x]=f1']) {
    const response = await request('/analytics/cube?' + query);
    assert.equal(response.status, 400, query);
    assert.equal(response.body.error.code, 'INVALID_REQUEST');
    assert.equal(response.body.ok, false);
  }
  assert.equal((await request('/analytics/facts?groupBy=crop')).status, 400);
  assert.equal((await request('/analytics/status?seasonId=winter')).status, 400);
  assert.equal((await request('/analytics/refresh?seasonId=winter', 'POST')).status, 400);
  assert.equal((await request('/analytics/refresh', 'POST', { seasonId: 'winter' })).status, 400);
  for (const path of ['/analytics/cube?fieldId=missing', '/analytics/facts?seasonId=missing']) {
    const response = await request(path);
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, 'NOT_FOUND');
  }
});
test('HTTP refresh running returns 409 using a real advisory lock', async () => {
  app = await startTestApp({ db });
  const lock = await db.pool.connect();
  try {
    await lock.query('BEGIN');
    await lock.query('SELECT pg_advisory_xact_lock($1)', [1736021301]);
    const response = await request('/analytics/refresh', 'POST');
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'ANALYTICS_REFRESH_RUNNING');
  } finally { await lock.query('ROLLBACK'); lock.release(); }
});
test('HTTP all analytics endpoints return sanitized 503 when DB is unavailable', async () => {
  // Deterministic driver failure: no connection or mutation of a different DB.
  const unavailable = { withTransaction: async () => { throw Object.assign(new Error('secret connection details'), { code: 'ECONNREFUSED' }); } };
  app = await startTestApp({ db: unavailable });
  for (const [path, method] of [['status', 'GET'], ['refresh', 'POST'], ['cube', 'GET'], ['facts', 'GET']]) {
    const response = await request('/analytics/' + path, method);
    assert.deepEqual(response, { status: 503, body: { ok: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'База данных недоступна' } } });
  }
});

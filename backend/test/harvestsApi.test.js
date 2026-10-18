const assert = require('node:assert/strict');
const { test, beforeEach, afterEach, after } = require('node:test');
const {
  resetTestDatabase,
  startTestApp,
  closeTestDatabase,
} = require('./helpers/testDatabase');
let db, app;
beforeEach(async () => {
  db = await resetTestDatabase();
  await db.query(`INSERT INTO core.fields(id,name,area) VALUES ('f','Поле',100),('f2','Пар',50);
    INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('c','Пшеница','W',200),('c2','Рожь','R',180);
    INSERT INTO core.seasons VALUES ('s','2026','2025-09-01','2026-12-31'),('old','2025','2024-09-01','2025-08-31');
    INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p','f','s','c',100),('po','f','old','c2',100);
    INSERT INTO core.equipment(id,name,type,model) VALUES ('e1','Трактор','tractor','M1'),('e2','Сеялка','seeder','M2');`);
  app = await startTestApp({ db });
});
afterEach(async () => {
  if (app) await app.close();
});
after(closeTestDatabase);
async function request(path, method = 'GET', input) {
  const response = await fetch(app.url + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: input === undefined ? undefined : JSON.stringify(input),
  });
  return {
    status: response.status,
    body: response.headers.get('content-type')?.includes('application/json')
      ? await response.json()
      : await response.text(),
  };
}
const input = {
  plantingId: 'p',
  date: '2026-08-01',
  grossHarvest: 25.1234,
  harvestedArea: 10,
};
test('harvest registration returns persisted DTO and computed yield', async () => {
  const response = await request('/harvests', 'POST', input);
  assert.equal(response.status, 201);
  assert.deepEqual(response.body.field, {
    id: 'f',
    name: 'Поле',
    area: 100,
    cadastralNumber: null,
    coordinates: null,
    seasonId: 's',
    planting: {
      id: 'p',
      fieldId: 'f',
      seasonId: 's',
      cropId: 'c',
      area: 100,
      plannedYield: null,
    },
    currentCrop: { id: 'c', name: 'Пшеница' },
  });
  assert.equal(response.body.plantingId, 'p');
  assert.equal(response.body.grossHarvest, 25.1234);
  assert.equal(response.body.yield, 25.1234);
  assert.deepEqual(
    (await request('/harvests/' + response.body.id)).body,
    response.body,
  );
});
test('harvest CRUD partial updates preserve omissions, explicit quality null clears and planting stays immutable', async () => {
  const created = await request('/harvests', 'POST', {
    ...input,
    grainQuality: '1 класс',
  });
  const path = '/harvests/' + created.body.id;
  const updated = await request(path, 'PUT', { grossHarvest: 0 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.yield, 0);
  assert.equal(updated.body.harvestedArea, 10);
  assert.equal(updated.body.grainQuality, '1 класс');
  assert.equal(
    (await request(path, 'PUT', { grainQuality: null })).body.grainQuality,
    null,
  );
  const before = (await request(path)).body;
  assert.deepEqual((await request(path, 'PUT', {})).body, before);
  assert.equal((await request(path, 'PUT', { plantingId: 'po' })).status, 422);
  assert.deepEqual((await request(path)).body, before);
  assert.equal((await request(path, 'PUT', { plantingId: 'p' })).status, 200);
  assert.deepEqual((await request(path, 'DELETE')).body, { deleted: true });
  assert.equal((await request(path)).status, 404);
  assert.equal((await request(path, 'PUT', {})).status, 404);
  assert.equal((await request(path, 'DELETE')).status, 404);
});
test('changing a harvest planting to an absent ID is an immutable-link 422', async () => {
  const created = await request('/harvests', 'POST', input);
  const path = '/harvests/' + created.body.id;
  const result = await request(path, 'PUT', {
    plantingId: 'missing',
    grossHarvest: 1,
  });
  assert.equal(result.status, 422);
  assert.deepEqual((await request(path)).body, created.body);
});
test('harvest numeric DTO validation and SQL area date FK rules never partially write', async () => {
  for (const patch of [
    { grossHarvest: '2.5' },
    { grossHarvest: null },
    { grossHarvest: 1e12 },
    { harvestedArea: '1' },
    { plantingId: 1 },
    { date: '2026-02-30' },
    { unknown: 1 },
    { id: 'caller' },
  ])
    assert.equal(
      (await request('/harvests', 'POST', { ...input, ...patch })).status,
      400,
    );
  for (const patch of [
    { grossHarvest: -1 },
    { harvestedArea: 0 },
    { harvestedArea: 101 },
    { date: '2027-01-01' },
  ])
    assert.equal(
      (await request('/harvests', 'POST', { ...input, ...patch })).status,
      422,
    );
  assert.equal(
    (await request('/harvests', 'POST', { ...input, plantingId: 'missing' }))
      .status,
    409,
  );
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.harvests')).rows[0].n,
    0,
  );
  const created = await request('/harvests', 'POST', {
    ...input,
    harvestedArea: 90,
  });
  assert.equal(
    (await request('/harvests', 'POST', { ...input, harvestedArea: 11 }))
      .status,
    422,
  );
  assert.equal(
    (
      await request('/harvests/' + created.body.id, 'PUT', {
        harvestedArea: 101,
      })
    ).status,
    422,
  );
  assert.equal(
    (await request('/harvests/' + created.body.id)).body.harvestedArea,
    90,
  );
});
test('harvest lists isolate seasons, sort ties by ID and share field detail DTO', async () => {
  await db.query(
    "INSERT INTO core.harvests VALUES ('b','p','2026-08-01',25,10,NULL),('a','p','2026-08-01',20,10,NULL),('old','po','2025-08-01',10,10,NULL)",
  );
  const result = await request('/harvests');
  assert.deepEqual(
    result.body.map(h => h.id),
    ['a', 'b'],
  );
  assert.deepEqual((await request('/fields/f')).body.harvests, result.body);
  assert.deepEqual(
    (await request('/harvests?seasonId=old')).body.map(h => h.id),
    ['old'],
  );
  assert.deepEqual((await request('/harvests?fieldId=f2')).body, []);
  assert.equal((await request('/harvests?seasonId=missing')).status, 404);
  assert.equal((await request('/harvests?fieldId=f&fieldId=f2')).status, 400);
});
test('XML harvest uses exact procedure on caller client with exact decimal/date values and no nested transaction', async () => {
  const {
    createHarvestsService,
  } = require('../src/services/core/harvestsService');
  const service = createHarvestsService({
    db: {
      withTransaction: () => {
        throw Error('nested transaction');
      },
    },
  });
  await db.withTransaction(
    async client => {
      const calls = [];
      const wrapper = {
        query: (text, values) => {
          calls.push(text);
          return client.query(text, values);
        },
      };
      const stored = await service.createInTransaction(wrapper, {
        id: 'xml-h',
        plantingId: 'p',
        date: '2026-08-02',
        grossHarvest: '999999999999.9999',
        harvestedArea: '1.0001',
        grainQuality: null,
      });
      assert.match(calls[0], /^CALL core\.register_harvest\(/);
      assert.match(calls[1], /^SELECT/);
      assert.deepEqual(stored, {
        id: 'xml-h',
        plantingId: 'p',
        date: '2026-08-02',
        grossHarvest: '999999999999.9999',
        harvestedArea: '1.0001',
        grainQuality: null,
      });
      assert.deepEqual(
        await service.getStoredInTransaction(client, 'xml-h'),
        stored,
      );
    },
    { isolation: 'SERIALIZABLE', retries: 2 },
  );
});
test('two concurrent registrations cannot exceed area and failed registration leaves no row', async () => {
  const results = await Promise.all([
    request('/harvests', 'POST', { ...input, harvestedArea: 60 }),
    request('/harvests', 'POST', { ...input, harvestedArea: 60 }),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 422]);
  assert.equal(
    (await db.query('SELECT sum(harvested_area) AS n FROM core.harvests'))
      .rows[0].n,
    '60.0000',
  );
});
test('harvest persists across app restart and unavailable database returns 503', async () => {
  const created = await request('/harvests', 'POST', input);
  await app.close();
  app = await startTestApp({ db });
  assert.deepEqual(
    (await request('/harvests/' + created.body.id)).body,
    created.body,
  );
  await app.close();
  const unavailable = async () => {
    throw Object.assign(new Error('unavailable'), { code: 'ECONNREFUSED' });
  };
  app = await startTestApp({
    db: { query: unavailable, withTransaction: unavailable },
  });
  for (const [path, method, body] of [
    ['/harvests', 'GET'],
    ['/harvests', 'POST', input],
    ['/harvests/' + created.body.id, 'PUT', { grossHarvest: 1 }],
  ]) {
    const response = await request(path, method, body);
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, 'DATABASE_UNAVAILABLE');
  }
});
test('without seasons harvest list is empty with no array fallback', async () => {
  await db.query('DELETE FROM core.plantings');
  await db.query('DELETE FROM core.seasons');
  assert.deepEqual((await request('/harvests')).body, []);
});

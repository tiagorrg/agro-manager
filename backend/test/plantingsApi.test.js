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
  await db.query(
    "INSERT INTO core.fields VALUES ('f','Поле',100,'23:01',NULL),('unplanted','Пар',50,NULL,NULL)",
  );
  await db.query(
    "INSERT INTO core.crops VALUES ('c','Пшеница','W',200,45),('c2','Рожь','R',180,NULL)",
  );
  await db.query(
    "INSERT INTO core.seasons VALUES ('old','2025','2024-09-01','2025-12-31'),('z','2026 z','2025-09-01','2026-12-31'),('a','2026 a','2025-09-01','2026-12-31')",
  );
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
const planting = {
  fieldId: 'f',
  seasonId: 'a',
  cropId: 'c',
  area: 60.1234,
  plannedYield: 42.5,
};
test('planting CRUD uses persisted numeric DTO and immutable parent links', async () => {
  const created = await request('/plantings', 'POST', planting);
  assert.equal(created.status, 201);
  assert.match(created.body.id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(created.body, { id: created.body.id, ...planting });
  const id = created.body.id;
  assert.equal((await request('/plantings/' + id)).status, 200);
  const updated = await request('/plantings/' + id, 'PUT', {
    area: 50,
    plannedYield: null,
    cropId: 'c2',
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.area, 50);
  assert.equal(updated.body.cropId, 'c2');
  assert.equal(updated.body.plannedYield, null);
  assert.deepEqual(
    (await request('/plantings/' + id, 'PUT', {})).body,
    updated.body,
  );
  assert.equal(
    (await request('/plantings/' + id, 'PUT', { fieldId: 'unplanted' })).status,
    422,
  );
  assert.equal(
    (await request('/plantings/' + id, 'PUT', { seasonId: 'old' })).status,
    422,
  );
  assert.equal(
    (
      await request('/plantings/' + id, 'PUT', {
        fieldId: 'f',
        seasonId: 'a',
        area: 49,
      })
    ).status,
    200,
  );
  assert.deepEqual((await request('/plantings/' + id, 'DELETE')).body, {
    deleted: true,
  });
  assert.equal((await request('/plantings/' + id)).status, 404);
});
test('season default latest date and id tie, explicit selection and no leakage', async () => {
  await db.query(
    "INSERT INTO core.plantings VALUES ('pa','f','a','c',60,40),('po','f','old','c2',70,NULL)",
  );
  await db.query(
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date,calendar_status,actual_date) VALUES ('oa','pa','Посев','2026-01-01','В процессе',NULL),('oo','po','Посев','2025-01-01','Запланировано',NULL)",
  );
  await db.query(
    "INSERT INTO core.harvests VALUES ('ha','pa','2026-08-01',20,10,NULL),('ho','po','2025-08-01',15,5,NULL)",
  );
  const list = await request('/fields');
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 2);
  assert.equal(list.body.find(f => f.id === 'f').planting.id, 'pa');
  const detail = await request('/fields/f');
  assert.equal(detail.body.seasonId, 'a');
  assert.equal(detail.body.currentCrop.id, 'c');
  assert.equal(detail.body.operations.length, 1);
  assert.equal(detail.body.operations[0].id, 'oa');
  assert.equal(detail.body.operations[0].status, 'Факт');
  assert.equal(detail.body.harvests.length, 1);
  assert.equal(detail.body.harvests[0].yield, 20);
  assert.equal(detail.body.harvests[0].grossHarvest, 20);
  const old = await request('/fields/f?seasonId=old');
  assert.equal(old.body.currentCrop.id, 'c2');
  assert.equal(old.body.operations[0].id, 'oo');
  assert.equal(old.body.harvests[0].id, 'ho');
  const none = await request('/fields/f?seasonId=z');
  assert.equal(none.body.planting, null);
  assert.equal(none.body.currentCrop, null);
  assert.deepEqual(none.body.operations, []);
  assert.deepEqual(none.body.harvests, []);
  assert.deepEqual(
    (await request('/plantings')).body.map(p => p.id),
    ['pa'],
  );
  assert.deepEqual(
    (await request('/plantings?seasonId=old')).body.map(p => p.id),
    ['po'],
  );
  assert.equal((await request('/fields/catalog?seasonId=missing')).status, 200);
  assert.ok(!('planting' in (await request('/fields/catalog')).body[0]));
  for (const path of ['/fields', '/fields/f', '/plantings'])
    assert.equal((await request(path + '?seasonId=missing')).status, 404);
});
test('SQL unique FK and cross-row guards return 409 and 422 without partial changes', async () => {
  const created = await request('/plantings', 'POST', planting);
  assert.equal(created.status, 201);
  assert.equal((await request('/plantings', 'POST', planting)).status, 409);
  assert.equal(
    (await request('/plantings', 'POST', { ...planting, fieldId: 'missing' }))
      .status,
    409,
  );
  assert.equal(
    (await request('/plantings', 'POST', { ...planting, seasonId: 'missing' }))
      .status,
    409,
  );
  assert.equal(
    (
      await request('/plantings', 'POST', {
        ...planting,
        seasonId: 'z',
        cropId: 'missing',
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request('/plantings', 'POST', {
        ...planting,
        seasonId: 'z',
        area: 101,
      })
    ).status,
    422,
  );
  for (const route of ['/fields/f', '/seasons/a', '/crops/c'])
    assert.equal((await request(route, 'DELETE')).status, 409);
  assert.equal((await request('/fields/f', 'PUT', { area: 50 })).status, 422);
  assert.equal(
    (await request('/fields/catalog')).body.find(f => f.id === 'f').area,
    100,
  );
  await db.query(
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('op',$1,'Посев','2026-08-01')",
    [created.body.id],
  );
  assert.equal(
    (await request('/seasons/a', 'PUT', { dateEnd: '2026-01-01' })).status,
    422,
  );
  assert.equal(
    (await request('/plantings/' + created.body.id, 'PUT', { cropId: 'c2' }))
      .status,
    422,
  );
  assert.equal(
    (await request('/plantings/' + created.body.id, 'DELETE')).status,
    409,
  );
  assert.equal(
    (await db.query("SELECT planned_date FROM core.operations WHERE id='op'"))
      .rows[0].planned_date,
    '2026-08-01',
  );
  assert.equal((await request('/seasons/a')).body.dateEnd, '2026-12-31');
});
test('no seasons means empty planting and seasonal field lists', async () => {
  await db.query('DELETE FROM core.seasons');
  assert.deepEqual((await request('/plantings')).body, []);
  assert.deepEqual((await request('/fields')).body, []);
  assert.equal((await request('/fields/catalog')).body.length, 2);
});

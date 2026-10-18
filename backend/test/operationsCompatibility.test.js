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
const input = { plantingId: 'p', type: 'Посев', plannedDate: '2026-05-01' };
test('completion requires actual date', async () => {
  const created = await request('/operations', 'POST', input);
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.field, {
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
  const id = created.body.id,
    originalPlannedDate = created.body.plannedDate;
  const response = await request(`/operations/${id}/status`, 'PATCH', {
    calendarStatus: 'Выполнено',
  });
  assert.equal(response.status, 422);
  const stored = (await request('/operations/' + id)).body;
  assert.equal(stored.calendarStatus, 'Запланировано');
  const result = await request(`/operations/${id}/status`, 'PATCH', {
    calendarStatus: 'Выполнено',
    actualDate: '2026-05-02',
  });
  assert.equal(result.status, 200);
  const completed = result.body;
  assert.equal(completed.calendarStatus, 'Выполнено');
  assert.equal(completed.date, completed.actualDate);
  assert.equal(completed.plannedDate, originalPlannedDate);
});
test('legacy POST resolves only exact default planting and never creates a planting', async () => {
  const legacy = {
    fieldId: 'f',
    cropId: 'c',
    type: 'Посев',
    date: '2025-10-01',
    timeStart: '09:00',
    timeEnd: '10:00',
  };
  const result = await request('/operations', 'POST', legacy);
  assert.equal(result.status, 201);
  assert.equal(result.body.plantingId, 'p');
  assert.equal(result.body.plannedDate, '2025-10-01');
  for (const value of [
    { ...legacy, cropId: 'c2' },
    { ...legacy, fieldId: 'f2' },
    { ...legacy, date: '2025-05-01' },
  ])
    assert.equal((await request('/operations', 'POST', value)).status, 422);
  assert.equal(
    (
      await request('/operations', 'POST', {
        fieldId: 'f',
        type: 'Посев',
        date: '2026-05-01',
      })
    ).status,
    201,
  );
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.plantings')).rows[0].n,
    2,
  );
});
test('projection chooses an entire actual or planned set and reschedule only changes plan', async () => {
  const created = await request('/operations', 'POST', {
    ...input,
    plannedTimeStart: '09:00',
    plannedTimeEnd: '10:00',
  });
  const path = '/operations/' + created.body.id;
  let result = await request(path + '/status', 'PATCH', {
    calendarStatus: 'В процессе',
  });
  assert.equal(result.body.status, 'Факт');
  assert.equal(result.body.date, input.plannedDate);
  assert.equal(result.body.timeStart, '09:00:00');
  result = await request(path + '/status', 'PATCH', {
    calendarStatus: 'В процессе',
    actualDate: '2026-05-03',
  });
  assert.equal(result.body.date, '2026-05-03');
  assert.equal(result.body.timeStart, null);
  assert.equal(result.body.timeEnd, null);
  result = await request(path + '/reschedule', 'PATCH', {
    date: '2026-05-04',
    timeStart: null,
    timeEnd: null,
  });
  assert.equal(result.body.actualDate, '2026-05-03');
  assert.equal(result.body.date, '2026-05-03');
  assert.equal(result.body.plannedDate, '2026-05-04');
  assert.equal(result.body.calendarStatus, 'В процессе');
  result = await request(path + '/status', 'PATCH', {
    calendarStatus: 'Запланировано',
  });
  assert.equal(result.body.date, '2026-05-04');
  const detail = (await request('/fields/f')).body;
  assert.deepEqual(detail.operations[0], result.body);
});
test('assignments are sorted, singular only for one, partial omissions preserve values and deletes retain audit', async () => {
  const created = await request('/operations', 'POST', {
    ...input,
    equipmentIds: ['e2', 'e1'],
    description: 'Тест',
  });
  const path = '/operations/' + created.body.id;
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.equipmentIds, ['e1', 'e2']);
  assert.deepEqual(
    created.body.equipmentList.map(e => e.id),
    ['e1', 'e2'],
  );
  assert.equal(created.body.equipmentId, null);
  assert.equal(created.body.equipment, null);
  const partial = await request(path, 'PUT', { description: null });
  assert.deepEqual(partial.body.equipmentIds, ['e1', 'e2']);
  assert.equal(partial.body.description, null);
  const one = await request(path, 'PUT', { equipmentIds: ['e2'] });
  assert.equal(one.body.equipmentId, 'e2');
  assert.equal(one.body.equipment.id, 'e2');
  const empty = await request(path, 'PUT', { equipmentIds: [] });
  assert.equal(empty.body.equipmentId, null);
  assert.equal(empty.body.equipment, null);
  assert.deepEqual(empty.body.equipmentList, []);
  assert.deepEqual((await request(path, 'PUT', {})).body, empty.body);
  assert.deepEqual((await request(path, 'DELETE')).body, { deleted: true });
  assert.equal((await request(path)).status, 404);
  const audit = (
    await db.query(
      'SELECT * FROM core.operation_audit WHERE operation_id=$1 ORDER BY changed_at,id',
      [created.body.id],
    )
  ).rows;
  assert.equal(audit[0].action, 'INSERT');
  assert.equal(audit.at(-1).action, 'DELETE');
});
test('invalid assignments rollback operation changes and audit atomically', async () => {
  const created = await request('/operations', 'POST', {
    ...input,
    equipmentIds: ['e1'],
  });
  const path = '/operations/' + created.body.id;
  const before = (
    await db.query('SELECT count(*)::int n FROM core.operation_audit')
  ).rows[0].n;
  assert.equal(
    (
      await request(path, 'PUT', {
        description: 'rollback',
        equipmentIds: ['e2', 'missing'],
      })
    ).status,
    409,
  );
  assert.deepEqual((await request(path)).body, created.body);
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.operation_audit')).rows[0]
      .n,
    before,
  );
  const count = (await db.query('SELECT count(*)::int n FROM core.operations'))
    .rows[0].n;
  assert.equal(
    (
      await request('/operations', 'POST', {
        ...input,
        equipmentIds: ['missing'],
      })
    ).status,
    409,
  );
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.operations')).rows[0].n,
    count,
  );
});
test('DTO validation, SQL rules, nullable reopen and missing records return stable errors', async () => {
  for (const patch of [
    { type: 'unknown' },
    { equipmentIds: ['e1', 'e1'] },
    { equipmentIds: [1] },
    { plantingId: 1 },
    { id: 'caller' },
    { unknown: true },
    { actualDate: '2026-02-30' },
    { plannedTimeStart: '25:00' },
    { status: 'Факт' },
  ])
    assert.equal(
      (await request('/operations', 'POST', { ...input, ...patch })).status,
      400,
    );
  assert.equal(
    (await request('/operations', 'POST', { ...input, plantingId: 'missing' }))
      .status,
    409,
  );
  assert.equal(
    (
      await request('/operations', 'POST', {
        ...input,
        plannedDate: '2027-01-01',
      })
    ).status,
    422,
  );
  const created = await request('/operations', 'POST', {
    ...input,
    calendarStatus: 'Выполнено',
    actualDate: '2026-05-02',
  });
  const path = '/operations/' + created.body.id;
  assert.equal((await request(path, 'PUT', { actualDate: null })).status, 422);
  assert.equal(
    (
      await request(path, 'PUT', {
        calendarStatus: 'В процессе',
        actualDate: null,
      })
    ).status,
    200,
  );
  assert.equal(
    (await request(path, 'PUT', { actualTimeStart: '10:00' })).status,
    422,
  );
  assert.equal((await request('/operations/missing', 'PUT', {})).status, 404);
  assert.equal((await request('/operations/missing', 'DELETE')).status, 404);
});
test('season lists use latest season, stable ties, filters and explicit missing errors', async () => {
  for (const id of ['b', 'a'])
    await db.query(
      "INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ($1,'p','Посев','2026-05-01')",
      [id],
    );
  await db.query(
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('old','po','Уборка','2025-08-01')",
  );
  assert.deepEqual(
    (await request('/operations')).body.map(o => o.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    (await request('/operations?seasonId=old')).body.map(o => o.id),
    ['old'],
  );
  assert.deepEqual((await request('/operations?fieldId=f2')).body, []);
  assert.deepEqual((await request('/operations?status=Факт')).body, []);
  assert.equal((await request('/operations?seasonId=missing')).status, 404);
  assert.equal(
    (await request('/operations?seasonId=s&seasonId=old')).status,
    400,
  );
});
test('operation persists across sequential app instances and DB outage is 503', async () => {
  const created = await request('/operations', 'POST', input);
  await app.close();
  app = await startTestApp({ db });
  assert.deepEqual(
    (await request('/operations/' + created.body.id)).body,
    created.body,
  );
  await app.close();
  const unavailable = async () => {
    throw Object.assign(new Error('connection unavailable'), {
      code: 'ECONNREFUSED',
    });
  };
  app = await startTestApp({
    db: { query: unavailable, withTransaction: unavailable },
  });
  for (const [path, method, body] of [
    ['/operations', 'GET'],
    ['/operations', 'POST', input],
    ['/operations/' + created.body.id, 'DELETE'],
  ]) {
    const result = await request(path, method, body);
    assert.equal(result.status, 503);
    assert.equal(result.body.error.code, 'DATABASE_UNAVAILABLE');
  }
});
test('XML operation methods use caller transaction and ID and stored camelCase projection', async () => {
  const {
    createOperationsService,
  } = require('../src/services/core/operationsService');
  const service = createOperationsService({
    db: {
      withTransaction: () => {
        throw Error('nested transaction');
      },
    },
  });
  await db.withTransaction(
    async client => {
      const stored = await service.createInTransaction(client, {
        ...input,
        id: 'xml-op',
        equipmentIds: ['e2', 'e1'],
      });
      assert.equal(stored.id, 'xml-op');
      assert.equal(stored.plannedDate, input.plannedDate);
      assert.equal(stored.actualDate, null);
      assert.deepEqual(stored.equipmentIds, ['e1', 'e2']);
      assert.ok(!('fieldId' in stored));
      assert.deepEqual(
        await service.getStoredInTransaction(client, 'xml-op'),
        stored,
      );
    },
    { isolation: 'SERIALIZABLE', retries: 2 },
  );
});
test('concurrent assignment replacements remain complete and serialize with audit', async () => {
  const created = await request('/operations', 'POST', input);
  const path = '/operations/' + created.body.id;
  const results = await Promise.all([
    request(path, 'PUT', { equipmentIds: ['e1'] }),
    request(path, 'PUT', { equipmentIds: ['e2'] }),
  ]);
  assert.deepEqual(
    results.map(r => r.status),
    [200, 200],
  );
  const final = (await request(path)).body;
  assert.equal(final.equipmentIds.length, 1);
  const audit = (
    await db.query(
      'SELECT after_snapshot FROM core.operation_audit WHERE operation_id=$1 ORDER BY changed_at DESC,id DESC LIMIT 1',
      [created.body.id],
    )
  ).rows[0];
  assert.deepEqual(
    audit.after_snapshot.equipment.map(e => e.id),
    final.equipmentIds,
  );
});
test('serialization retry repeats the whole operation and assignment callback without duplicate audit', async () => {
  const {
    createOperationsService,
  } = require('../src/services/core/operationsService');
  let attempts = 0,
    failed = false;
  const wrapped = {
    withTransaction: (callback, options) => {
      assert.equal(options.isolation, 'SERIALIZABLE');
      assert.equal(options.retries, 2);
      return db.withTransaction(async client => {
        attempts++;
        return callback({
          query: async (text, values) => {
            const result = await client.query(text, values);
            if (
              !failed &&
              text.startsWith('INSERT INTO core.operation_equipment') &&
              values[1] === 'e2'
            ) {
              failed = true;
              throw Object.assign(new Error('retry after assignment'), {
                code: '40001',
              });
            }
            return result;
          },
        });
      }, options);
    },
  };
  const result = await createOperationsService({ db: wrapped }).create({
    ...input,
    equipmentIds: ['e1', 'e2'],
  });
  assert.equal(attempts, 2);
  assert.deepEqual(result.equipmentIds, ['e1', 'e2']);
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.operations')).rows[0].n,
    1,
  );
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.operation_audit')).rows[0]
      .n,
    3,
  );
});
test('without seasons operations list is empty rather than falling back to legacy arrays', async () => {
  await db.query('DELETE FROM core.plantings');
  await db.query('DELETE FROM core.seasons');
  assert.deepEqual((await request('/operations')).body, []);
  assert.equal(
    (
      await request('/operations', 'POST', {
        fieldId: 'f',
        type: 'Посев',
        date: '2026-01-01',
      })
    ).status,
    422,
  );
});

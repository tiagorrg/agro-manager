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
const polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [39, 46],
      [40, 46],
      [40, 47],
      [39, 46],
    ],
  ],
};
const definitions = {
  fields: {
    name: 'Поле «Тёплый Стан»',
    area: 12.3456,
    cadastralNumber: '23:Я:01',
    coordinates: polygon,
  },
  crops: {
    name: 'Пшеница озимая',
    code: 'пш-01',
    vegetationPeriod: 270,
    plannedYield: 45.125,
  },
  seasons: {
    name: 'Озимый 2027',
    dateStart: '2026-09-01',
    dateEnd: '2027-08-31',
  },
  equipment: {
    name: 'Трактор №1',
    type: 'Трактор',
    model: 'Беларус',
    regNumber: 'АБ-123',
  },
};
for (const [entity, input] of Object.entries(definitions)) {
  test(`${entity} CRUD persists through a new HTTP app`, async () => {
    const created = await request('/' + entity, 'POST', input);
    assert.equal(created.status, 201);
    assert.match(created.body.id, /^[a-f0-9-]{36}$/);
    for (const [key, value] of Object.entries(input))
      assert.deepEqual(created.body[key], value);
    await app.close();
    app = await startTestApp({ db });
    const detail = await request(`/${entity}/${created.body.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.name, input.name);
    const updated = await request(`/${entity}/${created.body.id}`, 'PUT', {
      name: 'Новое имя',
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.name, 'Новое имя');
    assert.deepEqual(
      (await request(`/${entity}/${created.body.id}`, 'PUT', {})).body,
      updated.body,
    );
    for (const [key, value] of Object.entries(input))
      if (key !== 'name') assert.deepEqual(updated.body[key], value);
    const listed = await request(
      entity === 'fields' ? '/fields/catalog' : '/' + entity,
    );
    assert.equal(listed.status, 200);
    assert.equal(listed.body.length, 1);
    assert.deepEqual(
      (await request(`/${entity}/${created.body.id}`, 'DELETE')).body,
      { deleted: true },
    );
    assert.equal((await request(`/${entity}/${created.body.id}`)).status, 404);
    assert.equal(
      (await request(`/${entity}/${created.body.id}`, 'DELETE')).status,
      404,
    );
    assert.equal(
      (await request(`/${entity}/${created.body.id}`, 'PUT', { name: 'Нет' }))
        .status,
      404,
    );
  });
}
test('unplanted field has null crop', async () => {
  await db.query(
    "INSERT INTO core.fields(id,name,area) VALUES ('empty','Без посева',10)",
  );
  const response = await request('/fields/empty');
  const body = response.body;
  assert.equal(response.status, 200);
  assert.equal(body.currentCrop, null);
  assert.equal(body.planting, null);
  assert.equal(body.seasonId, null);
  assert.deepEqual(body.operations, []);
  assert.deepEqual(body.harvests, []);
  assert.deepEqual((await request('/fields')).body, []);
  assert.equal((await request('/fields/catalog')).body.length, 1);
});
test('fixed operation-type catalogue has four existing codes', async () => {
  const result = await request('/operation-types');
  assert.equal(result.status, 200);
  assert.deepEqual(
    result.body.map(x => x.code).sort(),
    ['Посев', 'Обработка', 'Уборка', 'ВнесениеУдобрений'].sort(),
  );
});
test('malformed DTOs and JSON return standard 400 errors', async () => {
  for (const [route, input] of [
    ['/fields', {}],
    ['/fields', { name: 'x', area: '2' }],
    ['/crops', { ...definitions.crops, vegetationPeriod: 1.5 }],
    ['/seasons', { ...definitions.seasons, dateStart: '2027-02-30' }],
    ['/equipment', { ...definitions.equipment, model: null }],
    [
      '/fields',
      {
        ...definitions.fields,
        coordinates: { type: 'Point', coordinates: [1, 2] },
      },
    ],
  ]) {
    const result = await request(route, 'POST', input);
    assert.equal(result.status, 400);
    assert.equal(result.body.ok, false);
    assert.equal(result.body.error.code, 'INVALID_REQUEST');
  }
  for (const value of [[], null, 'text'])
    assert.equal((await request('/fields', 'POST', value)).status, 400);
  assert.equal((await request('/fields?seasonId=a&seasonId=b')).status, 400);
  const malformed = await fetch(app.url + '/fields', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error.code, 'INVALID_REQUEST');
});
test('unique conflicts and local SQL rules have documented statuses', async () => {
  await request('/crops', 'POST', definitions.crops);
  const conflict = await request('/crops', 'POST', definitions.crops);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, 'CONFLICT');
  const rule = await request('/fields', 'POST', { name: 'x', area: -1 });
  assert.equal(rule.status, 422);
  assert.equal(rule.body.error.code, 'VALIDATION_ERROR');
  assert.equal(
    (
      await request('/seasons', 'POST', {
        name: 'Wrong',
        dateStart: '2027-10-01',
        dateEnd: '2027-01-01',
      })
    ).status,
    422,
  );
});
test('new services share transaction clients and XML methods never nest transactions', async () => {
  const factories = {
    fields: 'Fields',
    crops: 'Crops',
    seasons: 'Seasons',
    equipment: 'Equipment',
    plantings: 'Plantings',
  };
  let transactionCalls = 0;
  const serviceDb = {
    ...db,
    withTransaction: (...args) => {
      transactionCalls += 1;
      return db.withTransaction(...args);
    },
  };
  const services = Object.fromEntries(
    Object.entries(factories).map(([key, name]) => [
      key,
      require(`../src/services/core/${key}Service`)[`create${name}Service`]({
        db: serviceDb,
      }),
    ]),
  );
  await assert.rejects(
    () =>
      db.withTransaction(
        async client => {
          for (const [entity, input] of Object.entries(definitions)) {
            const value = await services[entity].createInTransaction(client, {
              ...input,
              ...(entity === 'fields' ? { area: '12.3456' } : {}),
              ...(entity === 'crops' ? { plannedYield: '45.1250' } : {}),
              id: 'xml-' + entity,
            });
            assert.equal(value.id, 'xml-' + entity);
            if (entity === 'fields') assert.equal(value.area, '12.3456');
            if (entity === 'crops') assert.equal(value.plannedYield, '45.1250');
            if (entity === 'seasons')
              assert.equal(value.dateStart, '2026-09-01');
            assert.equal(
              (await services[entity].getStoredInTransaction(client, value.id))
                .id,
              value.id,
            );
          }
          await services.plantings.createInTransaction(client, {
            id: 'xml-p',
            fieldId: 'xml-fields',
            seasonId: 'xml-seasons',
            cropId: 'xml-crops',
            area: '10.0000',
            plannedYield: null,
          });
          assert.deepEqual(
            await services.plantings.getStoredInTransaction(client, 'xml-p'),
            {
              id: 'xml-p',
              fieldId: 'xml-fields',
              seasonId: 'xml-seasons',
              cropId: 'xml-crops',
              area: '10.0000',
              plannedYield: null,
            },
          );
          throw new Error('rollback XML');
        },
        { isolation: 'SERIALIZABLE' },
      ),
    /rollback XML/,
  );
  assert.equal(transactionCalls, 0);
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.fields')).rows[0].n,
    0,
  );
});
test('exhausted transaction conflicts, unavailable database and unexpected errors are safe', async () => {
  for (const [code, status, expected] of [
    ['40001', 409, 'CONCURRENT_CHANGE'],
    ['40P01', 409, 'CONCURRENT_CHANGE'],
    ['ECONNREFUSED', 503, 'DATABASE_UNAVAILABLE'],
    ['XX000', 500, 'INTERNAL_SERVER_ERROR'],
  ]) {
    await app.close();
    const fail = async () => {
      throw Object.assign(new Error('secret postgres details'), { code });
    };
    app = await startTestApp({ db: { query: fail, withTransaction: fail } });
    const result = await request('/crops', 'POST', definitions.crops);
    assert.equal(result.status, status);
    assert.equal(result.body.error.code, expected);
    assert.ok(!JSON.stringify(result.body).includes('secret'));
  }
});
test('field write DTO is selected inside its single SERIALIZABLE transaction', async () => {
  const { createFieldsService } = require('../src/services/core/fieldsService');
  const isolations = [];
  const transactionDb = {
    ...db,
    withTransaction: (fn, options) =>
      db.withTransaction(async client => {
        isolations.push(
          (await client.query('SHOW transaction_isolation')).rows[0]
            .transaction_isolation,
        );
        return fn(client);
      }, options),
  };
  const service = createFieldsService({ db: transactionDb });
  await db.query(
    "INSERT INTO core.seasons VALUES ('a','Сезон','2026-01-01','2026-12-31')",
  );
  const created = await service.create(definitions.fields);
  assert.equal(created.seasonId, 'a');
  await service.update(created.id, { name: 'Правка' });
  await service.remove(created.id);
  assert.deepEqual(isolations, [
    'serializable',
    'serializable',
    'serializable',
  ]);
});
for (const code of ['40001', '40P01'])
  test(`HTTP write retries real ${code} three times then returns 409`, async () => {
    await db.query(`CREATE SEQUENCE public.retry_probe;
    CREATE FUNCTION public.reject_crop() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      PERFORM nextval('public.retry_probe'); RAISE EXCEPTION 'private detail' USING ERRCODE='${code}'; END $$;
    CREATE TRIGGER reject_crop BEFORE INSERT ON core.crops FOR EACH ROW EXECUTE FUNCTION public.reject_crop()`);
    const result = await request('/crops', 'POST', definitions.crops);
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'CONCURRENT_CHANGE');
    assert.equal(
      (await db.query('SELECT last_value FROM public.retry_probe')).rows[0]
        .last_value,
      '3',
    );
    assert.equal(
      (await db.query('SELECT count(*)::int n FROM core.crops')).rows[0].n,
      0,
    );
  });

test('season resolver returns the documented camelCase ISO Season', async () => {
  const { resolveReadSeason } = require('../src/services/core/seasonResolver');
  await db.query(
    "INSERT INTO core.seasons VALUES ('s','Сезон','2026-09-01','2027-08-31')",
  );
  assert.deepEqual(await resolveReadSeason(db), {
    id: 's',
    name: 'Сезон',
    dateStart: '2026-09-01',
    dateEnd: '2027-08-31',
  });
});
test('unknown DTO keys and PostgreSQL-incompatible dates are rejected as 400', async () => {
  for (const input of [
    { ...definitions.fields, constructor: 'unexpected' },
    JSON.parse('{"name":"x","area":10,"__proto__":{}}'),
    { ...definitions.fields, unexpected: true },
  ])
    assert.equal((await request('/fields', 'POST', input)).status, 400);
  assert.equal(
    (
      await request('/seasons', 'POST', {
        ...definitions.seasons,
        dateStart: '0000-01-01',
      })
    ).status,
    400,
  );
});
test('stored XML values retain all four decimal places beyond JS precision', async () => {
  const { createFieldsService } = require('../src/services/core/fieldsService');
  const service = createFieldsService({ db });
  await db.withTransaction(
    async client => {
      const created = await service.createInTransaction(client, {
        id: 'exact',
        name: 'Точное поле',
        area: '999999999999.9999',
      });
      assert.equal(created.area, '999999999999.9999');
      assert.deepEqual(
        await service.getStoredInTransaction(client, 'exact'),
        created,
      );
      assert.ok(!('currentCrop' in created));
      assert.ok(!('seasonId' in created));
    },
    { isolation: 'SERIALIZABLE' },
  );
  assert.equal(
    (
      await request('/fields', 'POST', {
        name: 'HTTP number required',
        area: '12.3456',
      })
    ).status,
    400,
  );
});

test('rounded NUMERIC overflow is a 400 DTO error and area boundaries stay finite', async () => {
  const overflow = await request('/crops', 'POST', {
    ...definitions.crops,
    plannedYield: 99999999.99996,
  });
  assert.equal(overflow.status, 400);
  assert.equal(overflow.body.error.code, 'INVALID_REQUEST');
  assert.equal(
    (await db.query('SELECT count(*)::int n FROM core.crops')).rows[0].n,
    0,
  );

  const crop = await request('/crops', 'POST', {
    ...definitions.crops,
    plannedYield: 99999999.9999,
  });
  assert.equal(crop.status, 201);
  assert.equal(crop.body.plannedYield, 99999999.9999);
  const update = await request('/crops/' + crop.body.id, 'PUT', {
    plannedYield: 99999999.99996,
  });
  assert.equal(update.status, 400);
  assert.equal(
    (await request('/crops/' + crop.body.id)).body.plannedYield,
    99999999.9999,
  );

  const field = await request('/fields', 'POST', {
    name: 'Предельная площадь',
    area: 999999999999.9999,
  });
  assert.equal(field.status, 201);
  assert.ok(Number.isFinite(field.body.area));
  assert.equal(
    (
      await db.query('SELECT area FROM core.fields WHERE id=$1', [
        field.body.id,
      ])
    ).rows[0].area,
    '999999999999.9999',
  );
  assert.equal(
    (
      await request('/fields', 'POST', {
        name: 'Переполнение',
        area: 999999999999.99996,
      })
    ).status,
    400,
  );
});

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { resetTestDatabase, closeTestDatabase, startTestApp } = require('./helpers/testDatabase');
const { seedSeasonFixture } = require('./helpers/seasonFixture');
const { parseExchangeXml, serializeExchangeXml } = require('../src/services/xml/xmlFormat');
const { exportDataset } = require('../src/services/xml/xmlExportService');
const { importDataset } = require('../src/services/xml/xmlImportService');
const { createHarvestsService } = require('../src/services/core/harvestsService');

let db;
beforeEach(async () => { db = await resetTestDatabase(); });
after(closeTestDatabase);
const fixture = () => parseExchangeXml(readFileSync(path.join(__dirname, 'fixtures/xml/valid-v1.xml'), 'utf8'));
const empty = () => Object.fromEntries(Object.keys(fixture()).map(key => [key, []]));
const total = counts => Object.values(counts).reduce((a, b) => a + b, 0);
const auditCount = async () => (await db.query('SELECT count(*) FROM core.operation_audit')).rows[0].count;
const totals = async () => (await db.query('SELECT sum(gross_t)::text AS mass, sum(harvested_area)::text AS area, (sum(gross_t)*10/sum(harvested_area))::text AS yield FROM core.harvests')).rows[0];
function rejectsIssue(status, collection, index, id) {
  return error => {
    assert.equal(error.status, status);
    assert.ok(error.details.some(item => item.collection === collection && item.index === index && (id === undefined || item.id === id)), JSON.stringify(error.details));
    return true;
  };
}
// Pause an actual transaction after a chosen statement, while another connection commits.
function pauseAfter(pattern) {
  let enter, resume;
  const entered = new Promise(resolve => { enter = resolve; });
  const release = new Promise(resolve => { resume = resolve; });
  let paused = false, attempts = 0;
  const wrapped = {
    withTransaction: (callback, options) => db.withTransaction(async client => {
      attempts++;
      return callback({ query: async (...args) => {
        const result = await client.query(...args);
        if (!paused && pattern.test(args[0])) { paused = true; enter(); await release; }
        return result;
      } });
    }, options),
  };
  return { wrapped, entered, resume, attempts: () => attempts };
}

test('source snapshot roundtrip into empty target preserves stored rows, references and weighted totals', async () => {
  await seedSeasonFixture(db);
  await db.query("UPDATE core.fields SET area=999999999999.9999,cadastral_number='  кадастр & <1>  ',coordinates=$1 WHERE id='f'", [fixture().fields[0].coordinates]);
  const source = await exportDataset(db);
  const sourceTotals = await totals();
  const sourceRows = parseExchangeXml(source);
  db = await resetTestDatabase();
  assert.equal((await db.query('SELECT count(*) FROM core.fields')).rows[0].count, '0');
  assert.equal((await db.query('SELECT count(*) FROM core.operation_types')).rows[0].count, '4');
  const counts = await importDataset(db, sourceRows);
  for (const key of Object.keys(sourceRows)) {
    assert.equal(counts.added[key], key === 'operationTypes' ? 0 : sourceRows[key].length);
    assert.equal(counts.skipped[key], key === 'operationTypes' ? 4 : 0);
  }
  assert.equal(await exportDataset(db), source);
  assert.deepEqual(await totals(), sourceTotals);
  const audits = await auditCount();
  assert.ok(BigInt(audits) > 0n);
  const second = await importDataset(db, parseExchangeXml(source));
  assert.equal(total(second.added), 0);
  assert.equal(total(second.skipped), Object.values(sourceRows).flat().length);
  assert.equal(await auditCount(), audits);
});

test('same physical values skip irrespective of JSON key order; decimals, nulls and text stay exact', async () => {
  const data = fixture();
  data.fields[0].area = '999999999999.9999';
  data.fields[0].name = '  Поле & <Север>\r\n  ';
  await importDataset(db, data);
  const coordinates = data.fields[0].coordinates;
  data.fields[0].coordinates = { coordinates: coordinates.coordinates, type: coordinates.type };
  assert.equal(total((await importDataset(db, data)).added), 0);
  const stored = parseExchangeXml(await exportDataset(db));
  assert.equal(stored.fields[0].area, data.fields[0].area);
  assert.equal(stored.fields[0].name, data.fields[0].name);
  assert.equal(stored.harvests[0].massTonnes, '400.0000');
  assert.equal(stored.operations[0].plannedTimeStart, '09:00:00');
  assert.equal(stored.operations[0].actualTimeStart, null);
});

test('same ID different values rejects updates, including operation type stored names', async () => {
  const data = fixture();
  await importDataset(db, data);
  for (const [collection, property, value] of [['fields', 'name', 'Другое'], ['operations', 'description', 'Правка'], ['harvests', 'massTonnes', '401.0000'], ['operationTypes', 'name', 'Другой тип']]) {
    const changed = empty();
    changed[collection] = [{ ...data[collection][0], [property]: value }];
    await assert.rejects(importDataset(db, changed), rejectsIssue(409, collection, 0));
  }
  assert.equal(parseExchangeXml(await exportDataset(db)).fields[0].name, data.fields[0].name);
});

test('natural keys conflict with database and within the file, with nullable keys allowed', async () => {
  const data = fixture();
  await importDataset(db, data);
  for (const [collection, patch] of [['fields', { cadastralNumber: 'cad' }], ['crops', {}], ['seasons', {}], ['equipment', { regNumber: 'reg' }], ['plantings', {}]]) {
    if (collection === 'fields') await db.query("UPDATE core.fields SET cadastral_number='cad'");
    if (collection === 'equipment') await db.query("UPDATE core.equipment SET reg_number='reg' WHERE id='e1'");
    const value = { ...data[collection][0], ...patch, id: 'collision' };
    const input = empty(); input[collection] = [value];
    await assert.rejects(importDataset(db, input), rejectsIssue(409, collection, 0, 'collision'));
    input[collection] = [{ ...value, id: 'one' }, { ...value, id: 'two' }];
    if (collection === 'fields') input.fields.forEach(row => { row.cadastralNumber = 'file-only'; });
    if (collection === 'equipment') input.equipment.forEach(row => { row.regNumber = 'file-only'; });
    if (collection === 'crops') input.crops.forEach(row => { row.name = 'file-only'; row.code = 'file-only'; });
    if (collection === 'seasons') input.seasons.forEach(row => { row.name = 'file-only'; });
    // Plantings intentionally collide with the existing composite business key too.
    await assert.rejects(importDataset(db, input), error => error.status === 409 && Array.isArray(error.details));
  }
});

test('each independent business key conflicts within an otherwise empty target', async () => {
  for (const [collection, first, second] of [
    ['crops', { id: 'a', name: 'Имя', code: 'A', vegetationPeriod: 1, plannedYield: null }, { id: 'b', name: 'Имя', code: 'B', vegetationPeriod: 1, plannedYield: null }],
    ['crops', { id: 'a', name: 'Первое', code: 'A', vegetationPeriod: 1, plannedYield: null }, { id: 'b', name: 'Второе', code: 'A', vegetationPeriod: 1, plannedYield: null }],
    ['plantings', { id: 'a', fieldId: 'f', cropId: 'c', seasonId: 's', area: '1.0000', plannedYield: null }, { id: 'b', fieldId: 'f', cropId: 'c', seasonId: 's', area: '1.0000', plannedYield: null }],
  ]) {
    const input = empty(); input[collection] = [first, second];
    await assert.rejects(importDataset(db, input), rejectsIssue(409, collection, 1, 'b'));
  }
  const nullable = empty();
  nullable.fields = [fixture().fields[0], { ...fixture().fields[0], id: 'second' }];
  assert.equal((await importDataset(db, nullable)).added.fields, 2);
});

test('fixed catalog compares arbitrary stored names and can restore only a known absent code', async () => {
  await db.query("UPDATE core.operation_types SET name='  Уборка <зерна>  ' WHERE code='Уборка'");
  const input = empty(); input.operationTypes = [{ code: 'Уборка', name: '  Уборка <зерна>  ' }];
  assert.equal((await importDataset(db, input)).skipped.operationTypes, 1);
  assert.ok(parseExchangeXml(await exportDataset(db)).operationTypes.some(row => row.name === '  Уборка <зерна>  '));
  await db.query("DELETE FROM core.operation_types WHERE code='Посев'");
  input.operationTypes = [{ code: 'Посев', name: '  Посев зерновых  ' }];
  assert.equal((await importDataset(db, input)).added.operationTypes, 1);
  assert.equal((await importDataset(db, input)).skipped.operationTypes, 1);
  input.operationTypes = [{ code: 'Посев', name: 'Правка' }];
  await assert.rejects(importDataset(db, input), rejectsIssue(409, 'operationTypes', 0, 'Посев'));
  input.operationTypes = [{ code: 'Новый код', name: 'Правка' }];
  await assert.rejects(importDataset(db, input), rejectsIssue(422, 'operationTypes', 0, 'Новый код'));
});

test('file plus database references, cumulative areas and dates are checked inside transaction', async () => {
  await seedSeasonFixture(db);
  const input = empty();
  input.harvests = [{ id: 'extra', plantingId: 'p', date: '2026-07-01', massTonnes: '1.0000', harvestedArea: '31.0000', grainQuality: null }];
  await assert.rejects(importDataset(db, input), rejectsIssue(422, 'harvests', 0, 'extra'));
  input.harvests[0].harvestedArea = '1.0000';
  input.harvests[0].date = '2028-01-01';
  await assert.rejects(importDataset(db, input), rejectsIssue(422, 'harvests', 0, 'extra'));
  input.harvests[0].date = '2026-07-01';
  assert.equal((await importDataset(db, input)).added.harvests, 1);
  const missing = empty();
  missing.operationEquipment = [{ operationId: 'done', equipmentId: 'missing' }];
  await assert.rejects(importDataset(db, missing), rejectsIssue(422, 'operationEquipment', 0));
  missing.operationEquipment = [];
  missing.plantings = [{ id: 'missing-parent', fieldId: 'no', seasonId: 's', cropId: 'w', area: '1.0000', plannedYield: null }];
  await assert.rejects(importDataset(db, missing), rejectsIssue(422, 'plantings', 0, 'missing-parent'));
  missing.plantings[0].fieldId = 'empty'; missing.plantings[0].area = '51.0000';
  await assert.rejects(importDataset(db, missing), rejectsIssue(422, 'plantings', 0, 'missing-parent'));
});

test('assignments have pair identity and can add to existing operations without replacing others', async () => {
  const data = fixture();
  data.operationEquipment = data.operationEquipment.slice(0, 1);
  const initial = await importDataset(db, data);
  assert.equal(initial.added.operations, 1); assert.equal(initial.added.operationEquipment, 1);
  const input = empty();
  input.operations = data.operations;
  input.operationEquipment = [{ operationId: 'o1', equipmentId: 'e1' }, { operationId: 'o1', equipmentId: 'e2' }];
  const count = await importDataset(db, input);
  assert.equal(count.added.operations, 0); assert.equal(count.skipped.operations, 1);
  assert.equal(count.added.operationEquipment, 1); assert.equal(count.skipped.operationEquipment, 1);
  assert.equal(parseExchangeXml(await exportDataset(db)).operationEquipment.length, 2);
  input.operations = []; input.operationEquipment = [{ operationId: 'o1', equipmentId: 'e1' }];
  assert.equal((await importDataset(db, input)).skipped.operationEquipment, 1);
  assert.equal(parseExchangeXml(await exportDataset(db)).operationEquipment.length, 2);
});

test('failed import leaves database unchanged', async () => {
  const beforeXml = await exportDataset(db);
  const auditCountBefore = await auditCount();
  const input = fixture();
  input.operationEquipment.push({ operationId: 'o1', equipmentId: 'absent-last' });
  await assert.rejects(importDataset(db, input), rejectsIssue(422, 'operationEquipment', 2));
  assert.deepEqual(await exportDataset(db), beforeXml);
  const auditCountAfter = await auditCount();
  assert.equal(auditCountAfter, auditCountBefore);
});

test('late SQL failure rolls back inserted operation, earlier assignment and their automatic audit', async () => {
  await db.query(`CREATE FUNCTION public.fail_last_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.equipment_id='e2' THEN RAISE EXCEPTION 'test last assignment' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER test_late_failure BEFORE INSERT ON core.operation_equipment FOR EACH ROW EXECUTE FUNCTION public.fail_last_assignment()`);
  const beforeXml = await exportDataset(db);
  const auditCountBefore = await auditCount();
  await assert.rejects(importDataset(db, fixture()), rejectsIssue(422, 'operationEquipment', 1));
  assert.deepEqual(await exportDataset(db), beforeXml);
  assert.equal(await auditCount(), auditCountBefore);
});

test('export keeps one readonly repeatable snapshot during concurrent source update', async () => {
  await seedSeasonFixture(db);
  const beforeXml = await exportDataset(db);
  const gate = pauseAfter(/FROM core\.fields/);
  const exporting = exportDataset(gate.wrapped);
  await gate.entered;
  try {
    await db.withTransaction(async client => {
      await client.query("UPDATE core.fields SET name='Изменено' WHERE id='f'");
      await client.query("UPDATE core.crops SET name='Изменённая культура' WHERE id='w'");
    });
  } finally { gate.resume(); }
  assert.equal(await exporting, beforeXml);
  assert.notEqual(await exportDataset(db), beforeXml);
});

test('concurrent XML import and ordinary harvest retry whole callback and cannot exceed planting area', async () => {
  await seedSeasonFixture(db);
  const input = empty();
  input.fields = [{ id: 'retry-field', name: 'Повтор', area: '1.0000', cadastralNumber: null, coordinates: null }];
  input.harvests = [{ id: 'xml-harvest', plantingId: 'p', date: '2026-07-01', massTonnes: '1.0000', harvestedArea: '20.0000', grainQuality: null }];
  const gate = pauseAfter(/FROM core\.harvests/);
  const importing = importDataset(gate.wrapped, input);
  const rejected = assert.rejects(importing, rejectsIssue(422, 'harvests', 0, 'xml-harvest'));
  await gate.entered;
  try {
    await createHarvestsService({ db }).create({ plantingId: 'p', date: '2026-07-01', grossHarvest: 1, harvestedArea: 20 });
  } finally { gate.resume(); }
  await rejected;
  assert.equal(gate.attempts(), 2);
  assert.equal((await db.query("SELECT count(*) FROM core.fields WHERE id='retry-field'")).rows[0].count, '0');
  assert.equal((await db.query("SELECT sum(harvested_area)::text AS area FROM core.harvests WHERE planting_id='p'")).rows[0].area, '70.0000');
});

test('HTTP uses XML attachment, strict raw UTF-8, exact media type guard and size limit', async () => {
  const app = await startTestApp({ db });
  try {
    const post = (body, headers) => fetch(`${app.url}/data-exchange/import`, { method: 'POST', body, headers });
    for (const headers of [{}, { 'content-type': 'application/json' }, { 'content-type': 'text/xml' }, { 'content-type': 'text/plain' }]) {
      const response = await post(Buffer.from('{bad json'), headers);
      assert.equal(response.status, 415);
      const body = await response.json(); assert.equal(body.ok, false); assert.ok(Array.isArray(body.error.details));
    }
    let response = await post(Buffer.from([0xc3, 0x28]), { 'content-type': 'application/xml' });
    assert.equal(response.status, 400); assert.equal((await response.json()).error.code, 'INVALID_XML');
    response = await post(Buffer.alloc(15 * 1024 * 1024 + 1, 32), { 'content-type': 'application/xml' });
    assert.equal(response.status, 413); assert.ok(Array.isArray((await response.json()).error.details));
    const exactLimit = Buffer.alloc(15 * 1024 * 1024, 32);
    exactLimit.write(serializeExchangeXml(empty()), 'utf8');
    response = await post(exactLimit, { 'content-type': 'application/xml' });
    assert.equal(response.status, 200); assert.equal(total((await response.json()).added), 0);
    response = await post('<agro-data>', { 'content-type': 'application/xml' });
    assert.equal(response.status, 400); assert.ok(Array.isArray((await response.json()).error.details));
    response = await post(serializeExchangeXml(fixture()), { 'content-type': 'application/xml; charset=utf-8' });
    assert.equal(response.status, 200); assert.equal((await response.json()).added.operationEquipment, 2);
    response = await fetch(`${app.url}/data-exchange/export`);
    assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'application/xml; charset=utf-8');
    assert.match(response.headers.get('content-disposition'), /attachment;.*agro-manager-v1\.xml/);
    assert.equal(await response.text(), await exportDataset(db));
    const changed = fixture(); changed.fields[0].name = 'Иное';
    response = await post(serializeExchangeXml(changed), { 'content-type': 'application/xml' });
    assert.equal(response.status, 409);
    const body = await response.json(); assert.equal(body.ok, false); assert.equal(body.error.details[0].collection, 'fields');
  } finally { await app.close(); }
});

test('HTTP exhausted serialization retries return one 409 response and leave no writes or audit', async () => {
  await db.query(`CREATE FUNCTION public.retry_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'test retry' USING ERRCODE='40001'; END $$;
    CREATE TRIGGER test_retry BEFORE INSERT ON core.operation_equipment FOR EACH ROW EXECUTE FUNCTION public.retry_assignment()`);
  let attempts = 0;
  const wrapped = { withTransaction: (callback, options) => db.withTransaction(client => {
    attempts++; return callback(client);
  }, options) };
  const app = await startTestApp({ db: wrapped });
  const beforeXml = await exportDataset(db), beforeAudit = await auditCount();
  try {
    const response = await fetch(`${app.url}/data-exchange/import`, {
      method: 'POST', headers: { 'content-type': 'application/xml' }, body: serializeExchangeXml(fixture()),
    });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.error.code, 'CONCURRENT_CHANGE'); assert.ok(Array.isArray(body.error.details));
    assert.equal(attempts, 3);
    assert.equal(await exportDataset(db), beforeXml); assert.equal(await auditCount(), beforeAudit);
  } finally { await app.close(); }
});


test('HTTP CRUD Polygon extras, holes and null survive export/import into guarded empty test database', async () => {
  const app = await startTestApp({ db });
  try {
    const request = async (route, method, body) => {
      const response = await fetch(app.url + route, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      assert.equal(response.status, method === 'POST' ? 201 : 200);
      return response.json();
    };
    const polygon = { type: 'Polygon', coordinates: [
      [[39,46],[40,46],[40,47],[39,46]],
      [[39.4,46.2],[39.6,46.2],[39.6,46.3],[39.4,46.2]],
    ], bbox: [39,46,40,47], source: { label: '<Survey & field>', revision: 1, tags: [null, true, 'a'] } };
    const created = await request('/fields', 'POST', { name: 'Граница с метаданными', area: 10, coordinates: polygon });
    assert.deepEqual(created.coordinates, polygon);
    const updatedPolygon = { ...polygon, source: { ...polygon.source, revision: 2 }, foreign: { nested: ['unchanged', { value: null }] } };
    const updated = await request('/fields/' + created.id, 'PUT', { coordinates: updatedPolygon });
    assert.deepEqual(updated.coordinates, updatedPolygon);
    const nullField = await request('/fields', 'POST', { name: 'Без границы', area: 5, coordinates: null });
    let response = await fetch(app.url + '/data-exchange/export');
    assert.equal(response.status, 200);
    const xml = await response.text();
    const parsed = parseExchangeXml(xml);
    assert.deepEqual(parsed.fields.find(row => row.id === created.id).coordinates, updatedPolygon);
    assert.equal(parsed.fields.find(row => row.id === nullField.id).coordinates, null);
    db = await resetTestDatabase();
    assert.equal((await db.query('SELECT count(*)::int AS n FROM core.fields')).rows[0].n, 0);
    response = await fetch(app.url + '/data-exchange/import', { method: 'POST', headers: { 'Content-Type': 'application/xml' }, body: xml });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).added.fields, 2);
    response = await fetch(app.url + '/data-exchange/export');
    assert.equal(response.status, 200);
    assert.deepEqual(parseExchangeXml(await response.text()), parsed);
  } finally { await app.close(); }
});

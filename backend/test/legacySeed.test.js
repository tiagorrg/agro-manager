const assert = require('node:assert/strict');
const { test, before, beforeEach, after } = require('node:test');
const { resetTestDatabase, closeTestDatabase } = require('./helpers/testDatabase');
const fields = require('../src/data/fields');
const harvests = require('../src/data/harvests');
const operations = require('../src/data/operations');
const crops = require('../src/data/crops');
const equipment = require('../src/data/equipment');
let db, seedLegacy, manifest;
before(() => {
  ({ seedLegacy } = require('../src/db/legacySeed'));
  manifest = require('../db/seeds/legacy-manifest.json');
});
beforeEach(async () => { db = await resetTestDatabase(); });
after(closeTestDatabase);
const seed = (data = manifest) => db.withTransaction((client) => seedLegacy(client, data), { isolation: 'SERIALIZABLE' });

test('legacy seed preserves mass units', async () => {
  const result = await seed();
  assert.equal(result.counts.harvests,40);
  const client = await db.pool.connect();
  try {
    assert.equal((await client.query("SELECT gross_t::text FROM core.harvests WHERE id='h1'")).rows[0].gross_t,'583.2000');
    const row = (await client.query("SELECT harvested_area::text,gross_t*10/harvested_area AS yield FROM core.harvests WHERE id='h1'")).rows[0];
    assert.equal(row.harvested_area, '120.5000');
    assert.ok(Math.abs(Number(row.yield)-48.39834024896266)<1e-10);
  } finally { client.release(); }
  assert.equal(result.differences.length, 40);
  assert.ok(result.differences.every((r) => Math.abs(r.massDifferenceT) <= 0.05000001));
});

test('seed preserves canonical backend IDs and exact counts independently from demo', async () => {
  const result = await seed();
  assert.deepEqual(result.counts, { fields:10,crops:2,seasons:5,plantings:50,operationTypes:4,equipment:7,operations:50,operationEquipment:50,harvests:40,operationAudit:100 });
  for (const [table, source] of [['fields',fields],['crops',crops],['equipment',equipment],['harvests',harvests],['operations',operations]]) {
    assert.deepEqual((await db.query(`SELECT id FROM core.${table} ORDER BY id`)).rows.map((r)=>r.id), source.map((r)=>r.id).sort());
  }
  const rows = (await db.query('SELECT id,date_start,date_end FROM core.seasons ORDER BY id')).rows;
  assert.deepEqual(rows, [2022,2023,2024,2025,2026].map((year)=>({ id:`season${year}`,date_start:`${year-1}-09-01`,date_end:`${year}-12-31` })));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM core.plantings WHERE season_id<>'season2026' AND planned_yield IS NOT NULL")).rows[0].n,0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM core.plantings p JOIN core.crops c ON c.id=p.crop_id WHERE p.season_id='season2026' AND p.planned_yield=c.planned_yield")).rows[0].n,10);
});

test('manifest explicitly reconstructs every area/date and preserves in-progress status and overlaps', async () => {
  assert.equal(manifest.harvests.length,40);
  assert.equal(manifest.operations.length,50);
  for (const row of manifest.harvests) {
    const legacy = harvests.find((h)=>h.id===row.id);
    assert.equal(row.harvestedArea, fields.find((f)=>f.id===legacy.fieldId).area);
    assert.ok(row.reconstruction.includes('area'));
    assert.ok(row.seasonId && row.plantingId);
  }
  for (const row of manifest.operations) {
    const legacy = operations.find((o)=>o.id===row.id);
    assert.equal(row.plannedDate,legacy.date);
    assert.equal(row.actualDate,legacy.status==='Факт' && ['В процессе','Выполнено'].includes(legacy.calendarStatus) ? legacy.date : null);
    assert.ok(row.reconstruction.includes('date'));
  }
  await seed();
  assert.deepEqual((await db.query("SELECT id,calendar_status,actual_date FROM core.operations WHERE id IN ('op38','op39') ORDER BY id")).rows, [38,39].map((id)=>({ id:`op${id}`,calendar_status:'В процессе',actual_date:'2026-06-09' })));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM core.operation_equipment WHERE operation_id IN ('op38','op39') AND equipment_id='eq3'")).rows[0].n,2);
});

test('repeat seed refuses nonempty domain data without deleting or overwriting it', async () => {
  await seed();
  await db.query("UPDATE core.fields SET name='Сохранить' WHERE id='field1'");
  await assert.rejects(()=>seed(), { code:'SEED_NOT_EMPTY' });
  assert.equal((await db.query("SELECT name FROM core.fields WHERE id='field1'")).rows[0].name,'Сохранить');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM core.harvests')).rows[0].n,40);
});

test('invalid manifest mapping or units fails with a report and leaves database empty', async () => {
  for (const corrupt of [
    (m)=>m.operations.pop(),
    (m)=>{m.harvests[0].plantingId='missing';},
    (m)=>{m.plantings[0].cropId='missing';},
    (m)=>{m.harvests[0].harvestedArea=1;},
    (m)=>{m.harvests[0].seasonId='season2026';},
  ]) {
    const bad=structuredClone(manifest); corrupt(bad);
    await assert.rejects(()=>seed(bad), (error)=>error.code==='SEED_INVALID_MANIFEST' && error.details.length>0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM core.fields')).rows[0].n,0);
  }
});


test('seed refuses partially populated independent catalogs or surviving audit', async () => {
  for (const [table,sql] of [
    ['crops', "INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('existing','Сохранить','EXISTING',1)"],
    ['seasons', "INSERT INTO core.seasons(id,name,date_start,date_end) VALUES ('existing','Сохранить','2020-01-01','2020-12-31')"],
    ['equipment', "INSERT INTO core.equipment(id,name,type,model) VALUES ('existing','Сохранить','t','m')"],
    ['operation_audit', "INSERT INTO core.operation_audit(id,operation_id,action) VALUES ('existing','deleted','DELETE')"],
  ]) {
    await db.query(sql);
    await assert.rejects(()=>seed(), (error)=>error.code==='SEED_NOT_EMPTY' && error.table===table);
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM core.${table}`)).rows[0].n,1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM core.fields')).rows[0].n,0);
    await db.query(`DELETE FROM core.${table}`);
  }
});

test('a late SQL failure rolls back the entire seed transaction', async () => {
  await db.query(`CREATE FUNCTION core.reject_seed_probe() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.id='h2' THEN RAISE EXCEPTION 'seed probe failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_seed_probe BEFORE INSERT ON core.harvests FOR EACH ROW EXECUTE FUNCTION core.reject_seed_probe()`);
  await assert.rejects(()=>seed(), { code:'P0001' });
  for (const table of ['fields','crops','seasons','plantings','equipment','operations','operation_equipment','harvests','operation_audit']) {
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM core.${table}`)).rows[0].n,0);
  }
});

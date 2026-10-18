const assert = require('node:assert/strict');
const { test, beforeEach, after } = require('node:test');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { resetTestDatabase, closeTestDatabase } = require('./helpers/testDatabase');
let db;
beforeEach(async () => { db = await resetTestDatabase(); });
after(closeTestDatabase);

async function base() {
  await db.query("INSERT INTO core.fields(id,name,area) VALUES ('field1','Поле',120.5)");
  await db.query("INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('crp1','Пшеница','WHEAT',270),('crp2','Подсолнечник','SUNFL',120)");
  await db.query("INSERT INTO core.seasons(id,name,date_start,date_end) VALUES ('season2026','2026','2025-09-01','2026-12-31')");
  await db.query("INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p1','field1','season2026','crp1',120.5)");
}

test('core contains exactly ten normalized tables and fixed operation type codes', async () => {
  const tables = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='core' AND table_type='BASE TABLE' ORDER BY table_name")).rows.map((r) => r.table_name);
  assert.deepEqual(tables, ['crops','equipment','fields','harvests','operation_audit','operation_equipment','operation_types','operations','plantings','seasons']);
  assert.deepEqual((await db.query('SELECT code FROM core.operation_types ORDER BY code')).rows.map((r) => r.code).sort(), ['ВнесениеУдобрений','Обработка','Посев','Уборка'].sort());
  const columns = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='core' AND table_name='fields'")).rows.map((r) => r.column_name);
  assert.ok(!columns.some((c) => /crop/i.test(c)), 'currentCrop is a seasonal projection');
  const harvestColumns = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='core' AND table_name='harvests'")).rows.map((r) => r.column_name);
  assert.ok(!harvestColumns.includes('yield'), 'yield is computed, never a second stored primary value');
});

test('a field has at most one crop per season', async () => {
  await base();
  await assert.rejects(() => db.query("INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p2','field1','season2026','crp2',50)"), { code: '23505' });
});

test('all missing dependent foreign keys are rejected', async () => {
  await base();
  await db.query("INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('valid_op','p1','Посев','2026-05-01')");
  const queries = [
    "INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p2','missing','season2026','crp1',1)",
    "INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p2','field1','missing','crp1',1)",
    "UPDATE core.plantings SET crop_id='missing' WHERE id='p1'",
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('o','missing','Посев','2026-05-01')",
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('o','p1','missing','2026-05-01')",
    "INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('h','missing','2026-06-01',1,1)",
    "INSERT INTO core.operation_equipment(operation_id,equipment_id) VALUES ('missing','missing')",
    "INSERT INTO core.operation_equipment(operation_id,equipment_id) VALUES ('valid_op','missing')",
  ];
  for (const sql of queries) await assert.rejects(() => db.query(sql), { code: '23503' });
});

test('deletion restricts history, cascades only assignments and preserves audit', async () => {
  await base();
  await db.query("INSERT INTO core.equipment(id,name,type,model) VALUES ('e','Машина','Трактор','Модель')");
  await db.query("INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('o','p1','Посев','2026-05-01')");
  await db.query("INSERT INTO core.operation_equipment VALUES ('o','e')");
  await db.query("INSERT INTO core.operation_audit(id,operation_id,action,before_snapshot,after_snapshot) VALUES ('a','o','INSERT',NULL,'{\"id\":\"o\"}')");
  for (const sql of ["DELETE FROM core.fields WHERE id='field1'", "DELETE FROM core.seasons WHERE id='season2026'", "DELETE FROM core.crops WHERE id='crp1'", "DELETE FROM core.plantings WHERE id='p1'", "DELETE FROM core.operation_types WHERE code='Посев'", "DELETE FROM core.equipment WHERE id='e'"]) {
    await assert.rejects(() => db.query(sql), { code: '23503' });
  }
  await db.query("DELETE FROM core.operations WHERE id='o'");
  assert.equal((await db.query('SELECT count(*)::int AS n FROM core.operation_equipment')).rows[0].n, 0);
  // C03 adds INSERT, assignment UPDATE and DELETE beside the retained manual row.
  assert.equal((await db.query('SELECT count(*)::int AS n FROM core.operation_audit')).rows[0].n, 4);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM core.operation_audit WHERE id='a'")).rows[0].n, 1);
});

test('local checks reject invalid numeric/date/time/status data and preserve null unique values', async () => {
  await base();
  for (const sql of [
    "UPDATE core.fields SET area=0", "UPDATE core.fields SET area='NaN'",
    "UPDATE core.crops SET planned_yield=-1", "UPDATE core.crops SET vegetation_period=0",
    "UPDATE core.plantings SET area=-1", "UPDATE core.plantings SET planned_yield=-1",
    "UPDATE core.seasons SET date_end='2025-01-01'",
    "INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('h','p1','2026-06-01',-1,1)",
    "INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('h','p1','2026-06-01',1,0)",
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date,calendar_status) VALUES ('o','p1','Посев','2026-05-01','unknown')",
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date,planned_time_start) VALUES ('o','p1','Посев','2026-05-01','10:00')",
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date,planned_time_start,planned_time_end) VALUES ('o','p1','Посев','2026-05-01','11:00','10:00')",
    "INSERT INTO core.operations(id,planting_id,type_code,planned_date,calendar_status) VALUES ('o','p1','Посев','2026-05-01','Выполнено')",
  ]) await assert.rejects(() => db.query(sql), { code: '23514' });
  await db.query("INSERT INTO core.equipment(id,name,type,model) VALUES ('e1','1','t','m'),('e2','2','t','m')");
  await db.query("INSERT INTO core.fields(id,name,area) VALUES ('f2','2',1),('f3','3',1)");
  await db.query("UPDATE core.fields SET cadastral_number='one' WHERE id='f2'");
  await assert.rejects(() => db.query("UPDATE core.fields SET cadastral_number='one' WHERE id='f3'"), { code: '23505' });
  await db.query("UPDATE core.equipment SET reg_number='one' WHERE id='e1'");
  await assert.rejects(() => db.query("UPDATE core.equipment SET reg_number='one' WHERE id='e2'"), { code: '23505' });
});

test('DATE serializes as the same YYYY-MM-DD in UTC and Europe/Moscow', async () => {
  await base();
  const code = `const {createDatabase}=require('./src/db/pool'); const db=createDatabase(process.env.TEST_DATABASE_URL); (async()=>{try{const r=await db.query("SELECT date_start,date_end FROM core.seasons WHERE id='season2026'");process.stdout.write(JSON.stringify(r.rows[0]));}finally{await db.end();}})().catch(()=>process.exitCode=1);`;
  for (const TZ of ['UTC','Europe/Moscow']) {
    const child = spawnSync(process.execPath, ['-e', code], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stderr, '');
    assert.deepEqual(JSON.parse(child.stdout), { date_start: '2025-09-01', date_end: '2026-12-31' });
  }
});

test('safe reset removes core and analytics before rebuilding the migrations', async () => {
  await base();
  await db.query('CREATE TABLE analytics.probe(id integer)');
  db = await resetTestDatabase();
  assert.equal((await db.query('SELECT count(*)::int AS n FROM core.fields')).rows[0].n, 0);
  assert.equal((await db.query("SELECT to_regclass('analytics.probe') AS name")).rows[0].name, null);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM analytics.fact_harvests')).rows[0].n, 0);
});

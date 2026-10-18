const assert = require('node:assert/strict');
const { test, beforeEach, after } = require('node:test');
const { resetTestDatabase, closeTestDatabase } = require('./helpers/testDatabase');
let db;
beforeEach(async () => {
  db = await resetTestDatabase();
  await db.query(`INSERT INTO core.fields(id,name,area) VALUES ('f','Field',100),('f2','Other',100);
    INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('c','Crop','C',100),('c2','Other','C2',100);
    INSERT INTO core.seasons VALUES ('s','Winter','2025-09-01','2026-08-31'),('s2','Overlap','2026-01-01','2026-12-31');
    INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p','f','s','c',100)`);
});
after(closeTestDatabase);
const harvest = (id, area=60, date='2026-06-01', mass=10) => ({text:'INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ($1,$2,$3,$4,$5)', values:[id,'p',date,mass,area]});
const rejects = (sql, code='23514') => assert.rejects(()=>db.query(sql), {code});

test('planting cannot exceed field; parent links immutable; history forbids crop changes', async () => {
  await rejects("INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('oversized','f2','s','c',101)");
  await rejects("UPDATE core.plantings SET area=101 WHERE id='p'");
  await rejects("UPDATE core.plantings SET field_id='f2' WHERE id='p'");
  await rejects("UPDATE core.plantings SET season_id='s2' WHERE id='p'");
  await db.query("UPDATE core.plantings SET crop_id='c2' WHERE id='p'");
  await db.query(harvest('h'));
  await rejects("UPDATE core.plantings SET crop_id='c' WHERE id='p'");
  await rejects("UPDATE core.plantings SET crop_id='missing' WHERE id='p'", '23503');
  await rejects("DELETE FROM core.plantings WHERE id='p'", '23503');
});

test('aggregate area guards direct insert/update/delete and planting/field shrink', async () => {
  await db.query(harvest('h1',60));
  await rejects(harvest('h2',41));
  await db.query(harvest('h2',40));
  await rejects("UPDATE core.harvests SET harvested_area=41 WHERE id='h2'");
  await rejects("UPDATE core.plantings SET area=99 WHERE id='p'");
  await rejects("UPDATE core.fields SET area=99 WHERE id='f'");
  await rejects("UPDATE core.harvests SET planting_id='missing' WHERE id='h2'",'23503');
  await db.query("INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p2','f2','s','c',100)");
  await rejects("UPDATE core.harvests SET planting_id='p2' WHERE id='h2'");
  await db.query("DELETE FROM core.harvests WHERE id='h2'");
  await db.query("UPDATE core.plantings SET area=60 WHERE id='p'");
  await db.query("UPDATE core.fields SET area=60 WHERE id='f'");
});

test('explicit overlapping cross-year seasons allow multiple plantings per field', async () => {
  await db.query("INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p2','f','s2','c',100)");
  await db.query(harvest('winter',2,'2025-10-01'));
  await rejects(harvest('outside',2,'2025-08-31'));
  await rejects("UPDATE core.harvests SET date='2026-09-01' WHERE id='winter'");
  await rejects("UPDATE core.seasons SET date_start='2026-01-01' WHERE id='s'");
});

test('operation dates, completion and operation history constrain season and crop', async () => {
  await rejects("INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('o','p','Посев','2025-08-31')");
  await db.query("INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('o','p','Посев','2025-10-01')");
  await rejects("UPDATE core.operations SET actual_date='2026-09-01' WHERE id='o'");
  await rejects("UPDATE core.operations SET calendar_status='Выполнено' WHERE id='o'");
  await db.query("UPDATE core.operations SET calendar_status='Выполнено',actual_date='2026-07-01' WHERE id='o'");
  await rejects("UPDATE core.seasons SET date_start='2026-01-01' WHERE id='s'");
  await rejects("UPDATE core.seasons SET date_end='2026-06-30' WHERE id='s'");
  await rejects("UPDATE core.plantings SET crop_id='c2' WHERE id='p'");
});

test('procedure is atomic, allows zero mass and weighted yield is 30 centners/ha', async () => {
  assert.equal((await db.query('SELECT sum(gross_t) AS mass FROM core.harvests')).rows[0].mass,null);
  const client=await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("CALL core.register_harvest('zero','p','2026-06-01',0,1,NULL)");
    assert.equal((await client.query("SELECT gross_t::text FROM core.harvests WHERE id='zero'")).rows[0].gross_t,'0.0000');
    await client.query('ROLLBACK');
  } finally {client.release();}
  await db.query("CALL core.register_harvest('h1','p','2026-06-01',10,2,NULL)");
  await db.query("CALL core.register_harvest('h2','p','2026-06-02',20,8,'good')");
  assert.equal(Number((await db.query('SELECT sum(gross_t)*10/sum(harvested_area) AS yield FROM core.harvests')).rows[0].yield),30);
  for (const sql of ["UPDATE core.harvests SET gross_t='NaN'", "UPDATE core.harvests SET harvested_area='NaN'", "UPDATE core.harvests SET gross_t=-1", "UPDATE core.harvests SET harvested_area=0", "UPDATE core.fields SET area='NaN'", "UPDATE core.plantings SET area='NaN'"]) await rejects(sql);
});

// Both transactions establish snapshots before either mutation starts; promises are
// awaited together. This catches snapshot races, rather than sequential duplicate calls.
async function race(sql1,sql2,isolation='READ COMMITTED') {
  const clients=await Promise.all([db.pool.connect(),db.pool.connect()]);
  try {
    await Promise.all(clients.map(async c=>{await c.query(`BEGIN ISOLATION LEVEL ${isolation}`); await c.query("SET LOCAL statement_timeout='5s'"); await c.query('SELECT count(*) FROM core.harvests');}));
    return await Promise.allSettled(clients.map(async(c,i)=>{
      try {await c.query(i===0?sql1:sql2); await c.query('COMMIT');}
      catch(e){await c.query('ROLLBACK');throw e;}
    }));
  } finally {clients.forEach(c=>c.release());}
}
async function invariant() {
  const row=(await db.query(`SELECT p.area<=f.area AND COALESCE(sum(h.harvested_area),0)<=p.area AS valid FROM core.plantings p JOIN core.fields f ON f.id=p.field_id LEFT JOIN core.harvests h ON h.planting_id=p.id WHERE p.id='p' GROUP BY p.area,f.area`)).rows[0];
  assert.equal(row.valid,true);
}

test('concurrent harvests cannot exceed planted area', async () => {
  const results=await race(harvest('h1'),harvest('h2'));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await db.query('SELECT sum(harvested_area)::text AS a FROM core.harvests WHERE planting_id=$1',['p'])).rows[0].a,'60.0000');
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'23514');
});

test('repeatable-read snapshots cannot bypass the aggregate guard', async () => {
  const results=await race(harvest('h1'),harvest('h2'),'REPEATABLE READ');
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'40001');
  await invariant();
});

test('serializable application retries still reject the second oversized harvest', async () => {
  const results=await Promise.allSettled(['h1','h2'].map(id=>db.withTransaction(c=>c.query(harvest(id)),{isolation:'SERIALIZABLE'})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'23514');
  await invariant();
});

test('harvest versus planting shrink remains valid for direct SQL', async () => {
  const results=await race(harvest('h1'),"UPDATE core.plantings SET area=50 WHERE id='p'");
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.ok(['23514','40P01'].includes(results.find(r=>r.status==='rejected').reason.code));
  await invariant();
});

test('harvest update and delete serialize with concurrent aggregate writes', async () => {
  await db.query(harvest('h0',40));
  let results=await race("UPDATE core.harvests SET harvested_area=80 WHERE id='h0'",harvest('h1',40));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await invariant();
  results=await race("DELETE FROM core.harvests WHERE id='h0'",harvest('h2',60));
  assert.ok(results.some(r=>r.status==='fulfilled'));
  await invariant();
});

test('season shrink versus harvest and field shrink versus planting cannot race past guards', async () => {
  const results=await race(harvest('h1'),"UPDATE core.seasons SET date_end='2026-05-01' WHERE id='s'");
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const bad=await db.query('SELECT h.id FROM core.harvests h JOIN core.plantings p ON p.id=h.planting_id JOIN core.seasons s ON s.id=p.season_id WHERE h.date NOT BETWEEN s.date_start AND s.date_end');
  assert.equal(bad.rowCount,0);
  await db.query("DELETE FROM core.harvests; UPDATE core.plantings SET area=50 WHERE id='p'");
  const more=await race("UPDATE core.plantings SET area=90 WHERE id='p'","UPDATE core.fields SET area=60 WHERE id='f'");
  assert.equal(more.filter(r=>r.status==='fulfilled').length,1);
  await invariant();
});


test('concurrent crop change and new history cannot create mismatched planting context', async () => {
  const results=await race(harvest('h1'),"UPDATE core.plantings SET crop_id='c2' WHERE id='p'");
  // If the crop change goes first both actions may succeed, with the harvest
  // belonging to the new crop. If history goes first the crop change must fail.
  const p=(await db.query("SELECT crop_id FROM core.plantings WHERE id='p'")).rows[0];
  assert.ok(results.some(r=>r.status==='fulfilled'));
  if(results.every(r=>r.status==='fulfilled')) assert.equal(p.crop_id,'c2');
  if(p.crop_id==='c') assert.equal(results[1].status,'rejected');
  await invariant();
});

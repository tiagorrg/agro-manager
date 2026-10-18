const assert = require('node:assert/strict');
const { test, beforeEach, after } = require('node:test');
const { resetTestDatabase, closeTestDatabase } = require('./helpers/testDatabase');
let db;
beforeEach(async()=>{
  db=await resetTestDatabase();
  await db.query(`INSERT INTO core.fields(id,name,area) VALUES ('f','Field',100);
    INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('c','Crop','C',100);
    INSERT INTO core.seasons VALUES ('s','Season','2026-01-01','2026-12-31');
    INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p','f','s','c',100);
    INSERT INTO core.equipment(id,name,type,model,reg_number) VALUES ('e1','Tractor','tractor','M1','R1'),('e2','Seeder','seeder','M2','R2');`);
});
after(closeTestDatabase);
const insert="INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('o','p','Посев','2026-05-01')";
const events=async()=> (await db.query("SELECT * FROM core.operation_audit WHERE operation_id='o' ORDER BY changed_at,id")).rows;

test('operation insert and update retain complete planting context and equipment snapshots',async()=>{
  await db.query(insert);
  let rows=await events();
  assert.equal(rows.length,1); assert.equal(rows[0].action,'INSERT'); assert.equal(rows[0].before_snapshot,null);
  assert.equal(rows[0].after_snapshot.planting.id,'p');
  assert.equal(rows[0].after_snapshot.field.name,'Field');
  assert.equal(rows[0].after_snapshot.season.id,'s');
  assert.equal(rows[0].after_snapshot.crop.code,'C');
  assert.deepEqual(rows[0].after_snapshot.equipment,[]);
  await db.query("INSERT INTO core.operation_equipment VALUES ('o','e1'),('o','e2')");
  await db.query("UPDATE core.operations SET description='Updated' WHERE id='o'");
  rows=await events();
  const event=rows.at(-1);
  assert.equal(event.action,'UPDATE'); assert.equal(event.before_snapshot.description,null); assert.equal(event.after_snapshot.description,'Updated');
  assert.deepEqual(event.after_snapshot.equipment.map(e=>[e.id,e.name,e.model,e.reg_number]),[['e1','Tractor','M1','R1'],['e2','Seeder','M2','R2']]);
});

test('assignment-only insert update delete produce before/after full equipment lists',async()=>{
  await db.query(insert);
  await db.query("INSERT INTO core.operation_equipment VALUES ('o','e1')");
  await db.query("UPDATE core.operation_equipment SET equipment_id='e2' WHERE operation_id='o'");
  await db.query("DELETE FROM core.operation_equipment WHERE operation_id='o'");
  const rows=await events();
  assert.equal(rows.length,4);
  assert.deepEqual(rows.slice(1).map(e=>[e.before_snapshot.equipment.map(x=>x.id),e.after_snapshot.equipment.map(x=>x.id)]),[[[],['e1']],[['e1'],['e2']],[['e2'],[]]]);
});

test('delete snapshot precedes cascading assignments and no phantom updates follow',async()=>{
  await db.query(insert); await db.query("INSERT INTO core.operation_equipment VALUES ('o','e1'),('o','e2')");
  const before=(await events()).length;
  await db.query("DELETE FROM core.operations WHERE id='o'");
  const rows=await events();
  assert.equal(rows.length,before+1); assert.equal(rows.at(-1).action,'DELETE'); assert.equal(rows.at(-1).after_snapshot,null);
  assert.deepEqual(rows.at(-1).before_snapshot.equipment.map(e=>e.id),['e1','e2']);
  assert.equal((await db.query('SELECT count(*)::int n FROM core.operation_equipment')).rows[0].n,0);
});

test('rollback removes operation and assignment audit events atomically',async()=>{
  const client=await db.pool.connect();
  try {await client.query('BEGIN');await client.query(insert);await client.query("INSERT INTO core.operation_equipment VALUES ('o','e1')");await client.query("UPDATE core.operations SET description='rollback'");await client.query("DELETE FROM core.operations WHERE id='o'");
    assert.equal((await client.query('SELECT count(*)::int n FROM core.operation_audit')).rows[0].n,4);
    await client.query('ROLLBACK');}
  finally{client.release();}
  assert.deepEqual(await events(),[]);
});


test('ON CONFLICT DO NOTHING leaves no assignment audit for skipped duplicate rows',async()=>{
  await db.query(insert);
  await db.query("INSERT INTO core.operation_equipment VALUES ('o','e1')");
  const before=await events();
  await db.query("INSERT INTO core.operation_equipment VALUES ('o','e1') ON CONFLICT DO NOTHING");
  assert.deepEqual(await events(),before);
});

test('moving an assignment records both affected operation snapshots',async()=>{
  await db.query(insert);
  await db.query("INSERT INTO core.operations(id,planting_id,type_code,planned_date) VALUES ('o2','p','Посев','2026-05-02')");
  await db.query("INSERT INTO core.operation_equipment VALUES ('o','e1')");
  await db.query("UPDATE core.operation_equipment SET operation_id='o2' WHERE operation_id='o'");
  const first=(await events()).at(-1);
  assert.deepEqual(first.before_snapshot.equipment.map(e=>e.id),['e1']);
  assert.deepEqual(first.after_snapshot.equipment,[]);
  const second=(await db.query("SELECT * FROM core.operation_audit WHERE operation_id='o2' ORDER BY changed_at DESC LIMIT 1")).rows[0];
  assert.deepEqual(second.before_snapshot.equipment,[]);
  assert.deepEqual(second.after_snapshot.equipment.map(e=>e.id),['e1']);
});

test('concurrent assignments serialize full snapshots at READ COMMITTED',async()=>{
  await db.query(insert);
  const clients=await Promise.all([db.pool.connect(),db.pool.connect()]);
  try {
    await Promise.all(clients.map(c=>c.query('BEGIN')));
    await Promise.all(clients.map(async(c,i)=>{await c.query('INSERT INTO core.operation_equipment VALUES ($1,$2)',['o',`e${i+1}`]);await c.query('COMMIT');}));
  } finally {await Promise.all(clients.map(c=>c.query('ROLLBACK')));clients.forEach(c=>c.release());}
  const rows=await events();
  assert.equal(rows.length,3);
  assert.equal(rows[1].before_snapshot.equipment.length,0);
  assert.equal(rows[1].after_snapshot.equipment.length,1);
  assert.deepEqual(rows[2].before_snapshot.equipment,rows[1].after_snapshot.equipment);
  assert.deepEqual(rows[2].after_snapshot.equipment.map(e=>e.id),['e1','e2']);
});

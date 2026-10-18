const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { mkdtemp, readFile, writeFile, rm, stat } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { resetTestDatabase, closeTestDatabase, startTestApp } = require('./helpers/testDatabase');
const { createDatabase } = require('../src/db/pool');
const { seedLegacy } = require('../src/db/legacySeed');
const { refreshAnalytics } = require('../src/services/analytics/refreshService');
const manifest = require('../db/seeds/legacy-manifest.json');
const { checkCoursework, loadQueries, requiredOperations } = require('../scripts/checkCourseworkQueries');
const { backupDatabase, parseConnection, toolCommand } = require('../scripts/backupDatabase');
const { restoreDatabase } = require('../scripts/restoreDatabase');

let db, directory, archive;
const ownedTargets = new Set();
const mode = process.env.DB_TRANSFER_MODE || 'docker';
const nativeBin = process.env.PG_BIN;
const sourceUrl = process.env.TEST_DATABASE_URL;
const options = () => ({ sourceUrl, mode, nativeBin });
const newTarget = () => `agro_restore_${randomUUID().replaceAll('-', '')}`;
const targetUrl = (name) => { const url = new URL(sourceUrl); url.pathname = '/' + name; return url.toString(); };
before(async () => {
  // Source fixture reset must pass BOTH URL and current_database checks in helper.
  assert.equal(parseConnection(sourceUrl).name, 'agro_manager_test');
  db = await resetTestDatabase();
  await db.withTransaction((client) => seedLegacy(client, manifest), { isolation: 'SERIALIZABLE' });
  await refreshAnalytics(db);
  directory = await mkdtemp(path.join(os.tmpdir(), 'agro-coursework-'));
  archive = path.join(directory, 'fixture.dump');
});
after(async () => {
  for (const name of ownedTargets) await db.query(`DROP DATABASE "${name}"`);
  await closeTestDatabase();
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function contents(database) {
  const tables = (await database.query(`SELECT schemaname,tablename FROM pg_tables
    WHERE schemaname IN ('core','analytics','public') ORDER BY 1,2`)).rows;
  const result = {};
  for (const { schemaname, tablename } of tables) {
    assert.match(schemaname + tablename, /^[a-z_]+$/);
    result[`${schemaname}.${tablename}`] = (await database.query(
      `SELECT to_jsonb(t) AS row FROM "${schemaname}"."${tablename}" t ORDER BY to_jsonb(t)::text COLLATE "C"`,
    )).rows;
  }
  return result;
}
async function structure(database) {
  const columns = (await database.query(`SELECT n.nspname, c.relname, a.attname,
    format_type(a.atttypid,a.atttypmod) AS type, a.attnotnull
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('core','analytics','public') AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
    ORDER BY 1,2,a.attnum`)).rows;
  const definitions = (await database.query(`
    SELECT 'constraint' AS kind,n.nspname AS schema,c.relname AS parent,k.conname AS name,pg_get_constraintdef(k.oid) AS definition
    FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('core','analytics','public')
    UNION ALL SELECT 'index',schemaname,tablename,indexname,indexdef FROM pg_indexes WHERE schemaname IN ('core','analytics','public')
    UNION ALL SELECT 'trigger',n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid)
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE NOT t.tgisinternal AND n.nspname IN ('core','analytics','public')
    UNION ALL SELECT 'routine',n.nspname,'',p.proname,pg_get_functiondef(p.oid)
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('core','analytics','public')
    ORDER BY 1,2,3,4,5`)).rows;
  return { columns, definitions };
}

test('coursework covers required operations with three queries', async () => {
  const { coverage, actualResults, expectedResults } = await checkCoursework(db);
  assert.ok(requiredOperations.every((name) => coverage[name].length >= 3));
  assert.deepEqual(actualResults, expectedResults);
  assert.equal(loadQueries().length, 24);
  assert.ok(coverage.grouping.length >= 3);
  assert.ok(coverage.sorting.length >= 3);
});

test('catalog rejects omitted grouping/sorting coverage and false structural labels', async () => {
  const source = await readFile(path.join(__dirname, '../db/coursework/queries.sql'), 'utf8');
  for (const operation of ['grouping', 'sorting']) {
    assert.ok(requiredOperations.includes(operation));
    assert.throws(() => loadQueries(source.replaceAll(',' + operation, '')), /Three distinct/);
  }
  assert.throws(() => loadQueries(source.replaceAll('GROUP BY', 'PARTITION BY')), /grouping/);
  assert.throws(() => loadQueries(source.replaceAll('ORDER BY', 'SORT BY')), /ORDER BY|sorting/);
});

test('transfer rejects ambiguous URLs and never invokes a shell or exposes credentials in argv', () => {
  for (const url of [undefined, 'file:///tmp/test', 'postgresql://u:p@localhost/agro?dbname=other',
    'postgresql://u:p@localhost/agro#other', 'postgresql://u:p@localhost/']) {
    assert.throws(() => parseConnection(url), /connection/i);
  }
  for (const transferMode of ['native','docker']) {
    const command = toolCommand('pg_dump', ['--format=custom'], {
      connection: parseConnection('postgresql://user:private@localhost:5432/fixture'),
      mode: transferMode, nativeBin: '/tools', service: 'db-test',
    });
    assert.ok(!JSON.stringify(command.args).includes('private'));
    assert.equal(command.env.PGPASSWORD, 'private');
    assert.equal(command.shell, false);
  }
});

test('backup and real restore retain complete rows, schema, nonempty audit, analytics, registry, aggregates and HTTP CRUD', async () => {
  await backupDatabase({ ...options(), file: archive });
  assert.equal((await stat(archive)).mode & 0o077, 0);
  await assert.rejects(() => backupDatabase({ ...options(), file: archive }), /exists/i);
  const name = newTarget();
  try {
    const restored = await restoreDatabase({ ...options(), file: archive, targetName: name, activeUrl: process.env.DATABASE_URL });
    assert.equal(restored.targetName, name);
    ownedTargets.add(name);
  } catch (error) { if (error.targetCreated) ownedTargets.add(name); throw error; }
  const target = createDatabase(targetUrl(name));
  let app;
  try {
    const expected = await contents(db);
    assert.ok(expected['core.operation_audit'].length > 0);
    assert.equal(expected['analytics.fact_harvests'].length, 40);
    assert.equal(expected['analytics.refresh_runs'].length, 1);
    assert.equal(expected['public.schema_migrations'].length, 4);
    assert.deepEqual(await contents(target), expected);
    assert.deepEqual(await structure(target), await structure(db));
    for (const schema of ['core','analytics']) {
      const table = schema === 'core' ? 'harvests' : 'fact_harvests';
      const sql = `SELECT count(*)::int AS n,sum(gross_t)::text AS mass,sum(harvested_area)::text AS area,
        (sum(gross_t)*10/sum(harvested_area))::text AS yield FROM ${schema}.${table}`;
      const aggregate = (await target.query(sql)).rows;
      assert.deepEqual(aggregate, (await db.query(sql)).rows);
      assert.equal(aggregate[0].n, 40);
      assert.equal(Number(aggregate[0].mass), 13986.7);
      assert.equal(Number(aggregate[0].area), 3686.8);
    }
    await checkCoursework(target);
    app = await startTestApp({ db: target });
    const request = async (route, method = 'GET', body) => {
      const response = await fetch(app.url + route, { method, headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, body: await response.json() };
    };
    const created = await request('/seasons', 'POST', { name: 'Restore CRUD', dateStart: '2027-09-01', dateEnd: '2028-08-31' });
    assert.equal(created.status, 201);
    const route = '/seasons/' + created.body.id;
    assert.equal((await request(route)).body.name, 'Restore CRUD');
    assert.equal((await request(route, 'PUT', { name: 'Restore updated' })).body.name, 'Restore updated');
    assert.equal((await request(route, 'DELETE')).status, 200);
    assert.equal((await request(route)).status, 404);
    // Restored guards, procedure and audit are live, not only catalog entries.
    await assert.rejects(() => target.query("UPDATE core.fields SET area=1 WHERE id='field1'"), { code: '23514' });
    await target.query("UPDATE core.operations SET description='restore proof' WHERE id='op1'");
    assert.equal((await target.query('SELECT count(*)::int AS n FROM core.operation_audit')).rows[0].n,
      expected['core.operation_audit'].length + 1);
    await target.withTransaction(async (client) => {
      const planting = (await client.query("SELECT id FROM core.plantings WHERE field_id='field1' AND season_id='season2026'")).rows[0].id;
      await client.query("CALL core.register_harvest('restore-harvest',$1,'2026-08-01',2,1,NULL)", [planting]);
      await client.query("DELETE FROM core.harvests WHERE id='restore-harvest'");
    });
    assert.deepEqual(await contents(db), expected); // source remained unchanged
    console.log('TRANSFER_PROOF', JSON.stringify({ sourceName: parseConnection(sourceUrl).name, targetName: name, mode, tables: Object.keys(expected).length,
      audit: expected['core.operation_audit'].length, facts: 40, migrations: 4, fullRowsEqual: true, httpCrud: true }));
  } finally { if (app) await app.close(); await target.end(); }
});

test('restore rejects source, active, invalid and preexisting populated/empty targets before changing them', async () => {
  const beforeRows = await contents(db);
  const sourceName = parseConnection(sourceUrl).name;
  for (const targetName of [sourceName, parseConnection(process.env.DATABASE_URL).name, 'bad; DROP DATABASE x', '--clean']) {
    await assert.rejects(() => restoreDatabase({ ...options(), file: archive, targetName, activeUrl: process.env.DATABASE_URL }));
  }
  const name = newTarget();
  await db.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
  ownedTargets.add(name); // only record after this invocation created it
  const target = createDatabase(targetUrl(name));
  try {
    await assert.rejects(() => restoreDatabase({ ...options(), file: archive, targetName: name }), /exists/i);
    await target.query('CREATE TABLE public.keep_me(id int); INSERT INTO public.keep_me VALUES (7)');
    await assert.rejects(() => restoreDatabase({ ...options(), file: archive, targetName: name }), /exists/i);
    assert.deepEqual((await target.query('SELECT * FROM public.keep_me')).rows, [{ id: 7 }]);
    assert.deepEqual(await contents(db), beforeRows);
  } finally { await target.end(); }
});

test('truncated archive rolls back actual pg_restore writes in the newly owned target', async () => {
  const data = await readFile(archive);
  const broken = path.join(directory, 'broken.dump');
  await writeFile(broken, data.subarray(0, data.length - 200));
  const name = newTarget();
  let failure;
  try { await restoreDatabase({ ...options(), file: broken, targetName: name }); }
  catch (error) { failure = error; if (error.targetCreated) ownedTargets.add(name); }
  assert.ok(failure, 'truncated archive must fail');
  assert.equal(failure.targetCreated, true, 'failure must happen after target creation, inside restore');
  const target = createDatabase(targetUrl(name));
  try {
    assert.deepEqual(await contents(target), {});
    console.log('ROLLBACK_PROOF', JSON.stringify({ targetName: name, targetCreated: true, userTables: 0 }));
  }
  finally { await target.end(); }
});

test('CLI rejects unsupported overwrite flags and missing archives without creating a target; transfer commands work', async () => {
  const failedName = newTarget();
  await assert.rejects(() => restoreDatabase({ ...options(), file: path.join(directory, 'missing.dump'), targetName: failedName }));
  assert.equal((await db.query('SELECT 1 FROM pg_database WHERE datname=$1', [failedName])).rowCount, 0);
  const run = (script, args, extra = {}) => spawnSync(process.execPath, [path.resolve(__dirname, '../scripts', script), ...args], {
    env: { ...process.env, BACKUP_DATABASE_URL: sourceUrl, COURSEWORK_DATABASE_URL: sourceUrl, ...extra }, encoding: 'utf8',
  });
  const invalid = run('restoreDatabase.js', ['--file', archive, '--target', failedName, '--clean', 'yes']);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /RESTORE_FAILED/);
  assert.ok(!invalid.stderr.includes(sourceUrl));
  const checked = run('checkCourseworkQueries.js', []);
  assert.equal(checked.status, 0, checked.stderr);
  const cliArchive = path.join(directory, 'cli.dump');
  const backed = run('backupDatabase.js', ['--file', cliArchive]);
  assert.equal(backed.status, 0, backed.stderr);
  const name = newTarget();
  const restored = run('restoreDatabase.js', ['--file', cliArchive, '--target', name]);
  const output = JSON.parse(restored.status === 0 ? restored.stdout : restored.stderr.replace('RESTORE_FAILED ', ''));
  if (output.targetCreated) ownedTargets.add(name);
  assert.equal(restored.status, 0);
  assert.equal(output.targetName, name);
});

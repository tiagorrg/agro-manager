const assert = require('node:assert/strict');
const { test, before, beforeEach, after } = require('node:test');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');

let db;
let createDatabase;
let migrate;
let helpers;

before(async () => {
  assert.ok(require.resolve('../src/db/pool'), 'database pool module exists');
  ({ createDatabase } = require('../src/db/pool'));
  ({ migrate } = require('../src/db/migrate'));
  helpers = require('./helpers/testDatabase');
});

beforeEach(async () => {
  if (!helpers) return;
  db = await helpers.resetTestDatabase();
  await db.query('CREATE TABLE tx_probe (id integer PRIMARY KEY)');
});

after(async () => { if (helpers) await helpers.closeTestDatabase(); });

test('transaction commits its result', async () => {
  const result = await db.withTransaction(async (client) => {
    await client.query('INSERT INTO tx_probe VALUES (1)');
    return 'saved';
  });
  assert.equal(result, 'saved');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM tx_probe')).rows[0].n, 1);
});

test('transaction rolls back on exception', async () => {
  await assert.rejects(() => db.withTransaction(async (client) => {
    await client.query('INSERT INTO tx_probe VALUES (1)');
    throw new Error('rollback');
  }), /rollback/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM tx_probe')).rows[0].n, 0);
});

for (const code of ['40001', '40P01']) {
  test(`transaction retries the entire block for ${code}`, async () => {
    let attempts = 0;
    const transactionIds = [];
    await db.withTransaction(async (client) => {
      attempts += 1;
      transactionIds.push((await client.query('SELECT txid_current() AS id')).rows[0].id);
      await client.query('INSERT INTO tx_probe VALUES ($1)', [attempts]);
      if (attempts < 3) await client.query(`DO $$ BEGIN RAISE EXCEPTION 'retry' USING ERRCODE = '${code}'; END $$`);
    }, { isolation: 'SERIALIZABLE' });
    assert.equal(attempts, 3);
    assert.equal(new Set(transactionIds).size, 3);
    assert.deepEqual((await db.query('SELECT id FROM tx_probe')).rows, [{ id: 3 }]);
  });
}

test('transaction stops after three attempts and releases the client', async () => {
  let attempts = 0;
  await assert.rejects(() => db.withTransaction(async (client) => {
    attempts += 1;
    await client.query("DO $$ BEGIN RAISE EXCEPTION 'retry' USING ERRCODE = '40001'; END $$");
  }, { retries: 20 }), { code: '40001' });
  assert.equal(attempts, 3);
  assert.equal(db.pool.waitingCount, 0);
  assert.equal(db.pool.idleCount, db.pool.totalCount);
});

test('transaction does not retry other SQL errors', async () => {
  let attempts = 0;
  await assert.rejects(() => db.withTransaction(async (client) => {
    attempts += 1;
    await client.query('SELECT 1 / 0');
  }), { code: '22012' });
  assert.equal(attempts, 1);
  assert.equal(db.pool.idleCount, db.pool.totalCount);
});

test('transaction supports read only snapshots and rejects unsafe isolation', async () => {
  await assert.rejects(() => db.withTransaction((client) => client.query('INSERT INTO tx_probe VALUES (1)'), {
    isolation: 'REPEATABLE READ READ ONLY',
  }), { code: '25006' });
  await assert.rejects(() => db.withTransaction(() => {}, { isolation: 'SERIALIZABLE; SELECT 1' }), /isolation/i);
});

test('migration runner is idempotent and rejects changed checksums', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'agro-migrations-'));
  const file = path.join(directory, '001_probe.sql');
  const initialCount = (await db.query('SELECT count(*)::int AS n FROM public.schema_migrations')).rows[0].n;
  try {
    await writeFile(file, 'CREATE TABLE migration_probe (id integer); INSERT INTO migration_probe VALUES (1);');
    await db.withTransaction((client) => client.query('SELECT 1'));
    const client = await db.pool.connect();
    try {
      await migrate(client, directory);
      await migrate(client, directory);
      assert.equal((await client.query('SELECT count(*)::int AS n FROM migration_probe')).rows[0].n, 1);
      assert.equal((await client.query('SELECT count(*)::int AS n FROM public.schema_migrations')).rows[0].n, initialCount + 1);
      await writeFile(file, 'SELECT 2;');
      await assert.rejects(() => migrate(client, directory), /checksum/i);
      assert.equal((await client.query("SELECT count(*)::int AS n FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory'")).rows[0].n, 0);
    } finally { client.release(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('failed migrations roll back their SQL and registry row', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'agro-migrations-'));
  const initialCount = (await db.query('SELECT count(*)::int AS n FROM public.schema_migrations')).rows[0].n;
  try {
    await writeFile(path.join(directory, '001_failed.sql'), 'CREATE TABLE failed_probe (id integer); SELECT 1 / 0;');
    const client = await db.pool.connect();
    try { await assert.rejects(() => migrate(client, directory), { code: '22012' }); }
    finally { client.release(); }
    assert.equal((await db.query("SELECT to_regclass('public.failed_probe') AS name")).rows[0].name, null);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.schema_migrations')).rows[0].n, initialCount);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('wrong TEST_DATABASE_URL is rejected before any cleanup', async () => {
  await db.query('INSERT INTO tx_probe VALUES (1)');
  const original = process.env.TEST_DATABASE_URL;
  try {
    for (const invalid of [undefined, original.replace(/_test(?=\?|$)/, ''), `${original}?database=agro_manager`]) {
      if (invalid === undefined) delete process.env.TEST_DATABASE_URL;
      else process.env.TEST_DATABASE_URL = invalid;
      await assert.rejects(() => helpers.resetTestDatabase(), /TEST_DATABASE_URL/);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM tx_probe')).rows[0].n, 1);
    }
  } finally { process.env.TEST_DATABASE_URL = original; }
});

test('health endpoints use the injected database and HTTP closes', async () => {
  const app = await helpers.startTestApp({ db });
  try {
    assert.deepEqual(await (await fetch(`${app.url}/health`)).json(), { status: 'ok' });
    assert.equal((await fetch(`${app.url}/health/db`)).status, 200);
  } finally { await app.close(); }
  await assert.rejects(() => fetch(`${app.url}/health`));
});

test('/health/db returns 503 when PostgreSQL is unavailable', async () => {
  const unavailable = createDatabase({ connectionString: 'postgresql://localhost:1/unavailable', connectionTimeoutMillis: 100 });
  const app = await helpers.startTestApp({ db: unavailable });
  try {
    const response = await fetch(`${app.url}/health/db`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'База данных недоступна' } });
    assert.equal((await fetch(`${app.url}/health`)).status, 200);
  } finally { await app.close(); await unavailable.end(); }
});

test('idle PostgreSQL failures log only a safe error code', async (context) => {
  const output = [];
  context.mock.method(console, 'error', (...args) => output.push(args));
  const control = createDatabase(process.env.TEST_DATABASE_URL);
  const client = await db.pool.connect();
  const pid = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  client.release();
  const idleError = new Promise((resolve) => db.pool.once('error', resolve));
  try {
    await control.query('SELECT pg_terminate_backend($1)', [pid]);
    const error = await idleError;
    assert.equal(error.code, '57P01');
    assert.deepEqual(output, [['PostgreSQL idle connection error:', '57P01']]);
    assert.ok(!JSON.stringify(output).includes(error.message));

    const secretUri = 'postgresql://private:secret@localhost/private';
    const message = `Connection failed: ${secretUri}`;
    db.pool.emit('error', Object.assign(new Error(message), { code: secretUri }));
    assert.deepEqual(output[1], ['PostgreSQL idle connection error:', 'UNKNOWN']);
    assert.ok(!JSON.stringify(output).includes(message));
    assert.ok(!JSON.stringify(output).includes(secretUri));
  } finally { await control.end(); }
});

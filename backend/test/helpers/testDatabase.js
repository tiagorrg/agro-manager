const { createDatabase } = require('../../src/db/pool');
const { migrate } = require('../../src/db/migrate');
const { createApp } = require('../../src/app');

let database;
let connectionString;

function validateTestUrl() {
  const value = process.env.TEST_DATABASE_URL;
  let url;
  try { url = new URL(value); }
  catch { throw new Error('TEST_DATABASE_URL must point to a dedicated _test database'); }
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !/^[a-zA-Z0-9_]+_test$/.test(name) ||
      url.searchParams.has('database') || url.searchParams.has('dbname')) {
    throw new Error('TEST_DATABASE_URL must point to a dedicated _test database without database overrides');
  }
  if (connectionString && connectionString !== value) throw new Error('TEST_DATABASE_URL changed while a test pool is open');
  return { value, name };
}

async function resetTestDatabase() {
  const { value, name } = validateTestUrl();
  if (!database) {
    database = createDatabase(value);
    connectionString = value;
  }
  const client = await database.pool.connect();
  try {
    const actual = (await client.query('SELECT current_database() AS name')).rows[0].name;
    if (actual !== name || !actual.endsWith('_test')) throw new Error('Unsafe TEST_DATABASE_URL: actual database name differs');
    // These application-owned schemas exist only inside the verified _test DB.
    await client.query('DROP SCHEMA IF EXISTS analytics CASCADE');
    await client.query('DROP SCHEMA IF EXISTS core CASCADE');
    await client.query('DROP SCHEMA public CASCADE');
    await client.query('CREATE SCHEMA public');
    await migrate(client);
  } finally { client.release(); }
  return database;
}

async function startTestApp({ db }) {
  const server = createApp({ db }).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

async function closeTestDatabase() {
  if (database) await database.end();
  database = undefined;
  connectionString = undefined;
}

module.exports = { resetTestDatabase, startTestApp, closeTestDatabase };

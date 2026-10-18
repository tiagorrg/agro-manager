const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { createDatabase } = require('../src/db/pool');

async function verifiedTestUrl() {
  const value = process.env.TEST_DATABASE_URL;
  const url = new URL(value);
  assert.equal(decodeURIComponent(url.pathname.slice(1)), 'agro_manager_test');
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
  assert.ok(!url.searchParams.has('database') && !url.searchParams.has('dbname'));
  const db = createDatabase(value);
  try {
    assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'agro_manager_test');
  } finally { await db.end(); }
  return value;
}

async function reservePort() {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function within(promise, ms, message) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    })]);
  } finally { clearTimeout(timer); }
}

async function startOwnedServer(t) {
  const databaseUrl = await verifiedTestUrl();
  const port = await reservePort();
  const child = spawn(process.execPath, [path.resolve(__dirname, '../src/index.js')], {
    env: { ...process.env, DATABASE_URL: databaseUrl, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  // Teardown targets only this test's child; never discover/kill a listener by port.
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
  });
  await within(new Promise((resolve, reject) => {
    child.stdout.on('data', chunk => {
      if (chunk.toString().includes('API сервер запущен')) resolve();
    });
    child.once('error', reject);
    child.once('exit', () => reject(new Error('Owned backend exited before listening')));
  }), 5000, 'Owned backend did not start');
  return { child, exited, port };
}

async function assertCleanShutdown({ child, exited, port }) {
  const start = Date.now();
  assert.ok(child.kill('SIGTERM'));
  const [code, signal] = await within(exited, 4500, 'Production backend did not drain HTTP connections within 4500ms');
  assert.equal(code, 0);
  assert.equal(signal, null);
  // Verify the production listener is actually gone, not just its launcher.
  const rebound = net.createServer();
  rebound.listen(port, '127.0.0.1');
  await once(rebound, 'listening');
  await new Promise((resolve, reject) => rebound.close(error => error ? reject(error) : resolve()));
  return Date.now() - start;
}

for (const route of ['/health', '/health/db']) {
  test(`production SIGTERM closes completed keepalive ${route} and releases its port`, { timeout: 12000 }, async t => {
    const owned = await startOwnedServer(t);
    const agent = new http.Agent({ keepAlive: true });
    t.after(() => agent.destroy());
    await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: owned.port, path: route, agent }, response => {
        assert.equal(response.statusCode, 200);
        response.resume();
        response.on('end', resolve);
      }).on('error', reject);
    });
    t.diagnostic(`shutdownMs=${await assertCleanShutdown(owned)}`);
  });
}

test('production SIGTERM bounds unfinished HTTP headers while the client stays open', { timeout: 12000 }, async t => {
  const owned = await startOwnedServer(t);
  const socket = net.connect(owned.port, '127.0.0.1');
  socket.on('error', () => {}); // A forced server close may reset the owned client.
  t.after(() => socket.destroy());
  await once(socket, 'connect');
  await new Promise((resolve, reject) => socket.write('GET /health HTTP/1.1\r\nHost: localhost\r\n', error => error ? reject(error) : resolve()));
  // Complete a separate request so the child has processed inbound events before SIGTERM.
  await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${owned.port}/health`, response => {
      response.resume(); response.on('end', resolve);
    }).on('error', reject);
  });
  assert.equal(socket.destroyed, false);
  t.diagnostic(`shutdownMs=${await assertCleanShutdown(owned)}`);
});

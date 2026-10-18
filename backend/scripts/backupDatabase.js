const { spawn } = require('node:child_process');
const { open, unlink } = require('node:fs/promises');
const path = require('node:path');
const { createDatabase } = require('../src/db/pool');

function parseConnection(value) {
  try {
    const url = new URL(value);
    const name = decodeURIComponent(url.pathname.slice(1));
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
      !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name) || url.search || url.hash ||
      !url.username || /[\x00-\x1f\x7f]/.test(decodeURIComponent(url.username + url.password))) throw new Error();
    return { url, name };
  } catch { throw new Error('Invalid connection: use a PostgreSQL URL with explicit host, user and database; no query overrides'); }
}
function toolCommand(tool, args, { connection, mode = 'docker', nativeBin, service = 'db' }) {
  if (!['pg_dump','pg_restore'].includes(tool)) throw new Error('Unsupported transfer tool');
  if (!['native','docker'].includes(mode)) throw new Error('Select docker or native transfer mode');
  if (!['db','db-test'].includes(service)) throw new Error('Unknown Compose database service');
  if (mode === 'native' && (!nativeBin || !path.isAbsolute(nativeBin))) throw new Error('Native mode requires absolute PG_BIN');
  const { url, name } = connection;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PG')));
  Object.assign(env, { PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: name, PGCONNECT_TIMEOUT: '5', PGAPPNAME: 'agro-transfer' });
  if (mode === 'native') return { executable: path.join(nativeBin, tool), args, env, shell: false };
  // The host URL and node preflight address the SAME server through its published port.
  // Inside Docker Desktop, localhost names the container, so use its host gateway.
  if (['localhost','127.0.0.1','[::1]'].includes(env.PGHOST)) env.PGHOST = 'host.docker.internal';
  return { executable: 'docker', args: ['compose', '-f', path.resolve(__dirname, '../../compose.db.yml'),
    'exec', '-T', ...Object.keys(env).filter((key) => key.startsWith('PG')).flatMap((key) => ['-e', key]),
    service, tool, ...args], env, shell: false };
}
function runTool(tool, args, options, { input, output, capture = false } = {}) {
  const command = toolCommand(tool, args, options);
  return new Promise((resolve, reject) => {
    const child = spawn(command.executable, command.args, { env: command.env, shell: false,
      stdio: [input ?? 'ignore', output ?? (capture ? 'pipe' : 'ignore'), 'ignore'] });
    let result = '';
    if (capture) child.stdout.on('data', (chunk) => { result += chunk.toString(); });
    child.once('error', () => reject(new Error('Database transfer tool could not start')));
    child.once('close', (code) => code === 0 ? resolve(result) : reject(new Error('Database transfer tool failed')));
  });
}
async function verifyConnection(db, connection) {
  const row = (await db.query(`SELECT current_database() AS name,current_user AS owner,
    current_setting('server_version_num')::int AS version`)).rows[0];
  if (row.name !== connection.name || row.version < 170000 || row.version >= 180000) {
    throw new Error('Connection identity or PostgreSQL17 version check failed');
  }
  return row;
}
async function verifyTools(options) {
  for (const tool of ['pg_dump','pg_restore']) {
    const version = await runTool(tool, ['--version'], options, { capture: true });
    if (!/^pg_(?:dump|restore) \(PostgreSQL\) 17\./.test(version)) throw new Error('PostgreSQL17 tools required');
  }
}
async function backupDatabase({ sourceUrl = process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL,
  file, mode = process.env.DB_TRANSFER_MODE || 'docker', nativeBin = process.env.PG_BIN,
  service = process.env.DB_TRANSFER_SERVICE || 'db' } = {}) {
  const connection = parseConnection(sourceUrl);
  if (!file) throw new Error('Archive file is required');
  const options = { connection, mode, nativeBin, service };
  const db = createDatabase(sourceUrl);
  let handle;
  let created = false;
  try {
    await verifyConnection(db, connection);
    await verifyTools(options);
    try { handle = await open(file, 'wx', 0o600); created = true; }
    catch (error) { if (error.code === 'EEXIST') throw new Error('Archive already exists'); throw error; }
    // Whole database: core, audit, analytics and public.schema_migrations, without role ownership/ACL portability issues.
    await runTool('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--no-password'], options, { output: handle.fd });
    if ((await handle.stat()).size === 0) throw new Error('Archive is empty');
    return { sourceName: connection.name, file: path.resolve(file), mode };
  } catch (error) {
    if (handle) { await handle.close(); handle = undefined; }
    if (created) await unlink(file);
    throw error;
  } finally { if (handle) await handle.close(); await db.end(); }
}
function cliArguments(args, allowed) {
  const result = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!allowed.includes(args[i]) || !args[i+1] || Object.hasOwn(result, args[i])) throw new Error('Invalid transfer arguments');
    result[args[i]] = args[i+1];
  }
  return result;
}
if (require.main === module) {
  Promise.resolve().then(() => {
    const args = cliArguments(process.argv.slice(2), ['--file','--mode']);
    return backupDatabase({ file: args['--file'], mode: args['--mode'] });
  }).then(({ sourceName, mode }) => console.log(JSON.stringify({ ok: true, sourceName, mode })))
    .catch(() => { console.error('BACKUP_FAILED: проверьте источник, PostgreSQL17 tools и новый путь архива'); process.exitCode = 1; });
}
module.exports = { backupDatabase, parseConnection, toolCommand, runTool, verifyConnection, verifyTools, cliArguments };

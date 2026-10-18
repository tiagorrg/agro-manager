const { open } = require('node:fs/promises');
const { createDatabase } = require('../src/db/pool');
const { parseConnection, runTool, verifyConnection, verifyTools, cliArguments } = require('./backupDatabase');

async function restoreDatabase({ sourceUrl = process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL,
  activeUrl = process.env.DATABASE_URL, targetName, file, mode = process.env.DB_TRANSFER_MODE || 'docker',
  nativeBin = process.env.PG_BIN, service = process.env.DB_TRANSFER_SERVICE || 'db' } = {}) {
  const source = parseConnection(sourceUrl);
  const active = parseConnection(activeUrl);
  // Never accept arbitrary connection strings/flags as target names. Existing databases
  // are refused even when empty: CREATE below is the ownership proof for this invocation.
  if ([source.name, active.name, 'agro_manager', 'postgres', 'template0', 'template1'].includes(targetName)) {
    throw new Error('Restore target cannot be active or source database');
  }
  if (!/^agro_restore_[a-z0-9_]{1,45}$/.test(targetName || '')) throw new Error('Invalid restore target name');
  if (!file) throw new Error('Archive file is required');
  const targetUrl = new URL(sourceUrl);
  targetUrl.pathname = '/' + targetName;
  const targetConnection = parseConnection(targetUrl.toString());
  const options = { connection: targetConnection, mode, nativeBin, service };
  const admin = createDatabase(sourceUrl);
  let target, handle, targetCreated = false;
  try {
    const identity = await verifyConnection(admin, source);
    if ((await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [targetName])).rowCount) {
      throw new Error('Restore target already exists (empty targets are also refused)');
    }
    await verifyTools(options);
    handle = await open(file, 'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size === 0) throw new Error('Restore requires a nonempty regular archive');
    await runTool('pg_restore', ['--list'], options, { input: handle.fd });
    await handle.close();
    handle = await open(file, 'r');
    // targetName is an allowlisted identifier; no values are interpolated into shell code.
    await admin.query(`CREATE DATABASE "${targetName}" TEMPLATE template0`);
    targetCreated = true;
    target = createDatabase(targetUrl.toString());
    await verifyConnection(target, targetConnection);
    const owner = (await target.query(`SELECT pg_get_userbyid(datdba) AS owner
      FROM pg_database WHERE datname=current_database()`)).rows[0].owner;
    if (owner !== identity.owner) throw new Error('Restore target is not owned by the creating role');
    const occupied = (await target.query(`SELECT EXISTS (
      SELECT 1 FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg_%'
      UNION ALL SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
      UNION ALL SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'
      UNION ALL SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public'
    ) AS occupied`)).rows[0].occupied;
    if (occupied) throw new Error('Restore target is not empty');
    await runTool('pg_restore', ['--dbname', targetName, '--single-transaction', '--exit-on-error',
      '--no-owner', '--no-privileges', '--no-password'], options, { input: handle.fd });
    return { targetName, targetCreated, mode };
  } catch (error) {
    // Preserve the newly created target for inspection. Never drop preexisting DBs,
    // terminate other sessions or offer --clean/overwrite. Atomic restore leaves it empty on SQL failure.
    error.targetCreated = targetCreated;
    if (targetCreated) error.targetName = targetName;
    throw error;
  } finally { if (handle) await handle.close(); if (target) await target.end(); await admin.end(); }
}
if (require.main === module) {
  Promise.resolve().then(() => {
    const args = cliArguments(process.argv.slice(2), ['--file','--target','--mode']);
    return restoreDatabase({ file: args['--file'], targetName: args['--target'], mode: args['--mode'] });
  }).then((result) => console.log(JSON.stringify({ ok: true, ...result })))
    .catch((error) => { console.error('RESTORE_FAILED', JSON.stringify({ targetCreated: Boolean(error.targetCreated),
      ...(error.targetCreated ? { targetName: error.targetName } : {}) })); process.exitCode = 1; });
}
module.exports = { restoreDatabase };

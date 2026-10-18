const { readdir, readFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');

const MIGRATION_DIR = path.resolve(__dirname, '../../db/migrations');
const LOCK_KEY = 1736021101;

async function migrate(client, migrationDir = MIGRATION_DIR) {
  const files = await readdir(migrationDir);
  const migrations = await Promise.all(files.filter((name) => /^\d+.*\.sql$/.test(name)).sort().map(async (version) => {
    const sql = await readFile(path.join(migrationDir, version), 'utf8');
    return { version, sql, checksum: createHash('sha256').update(sql).digest('hex') };
  }));
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const applied = new Map((await client.query('SELECT version, checksum FROM public.schema_migrations')).rows
      .map((row) => [row.version, row.checksum]));
    for (const migration of migrations) {
      if (applied.has(migration.version) && applied.get(migration.version) !== migration.checksum) {
        throw new Error(`Migration checksum mismatch: ${migration.version}`);
      }
    }
    for (const migration of migrations) {
      if (applied.has(migration.version)) continue;
      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query('INSERT INTO public.schema_migrations (version, checksum) VALUES ($1, $2)',
          [migration.version, migration.checksum]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
  }
}

module.exports = { migrate, MIGRATION_DIR };

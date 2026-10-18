const { createDatabase } = require('../src/db/pool');
const { migrate } = require('../src/db/migrate');

async function main() {
  const db = createDatabase();
  try {
    const client = await db.pool.connect();
    try { await migrate(client); }
    finally { client.release(); }
    console.log('Миграции базы данных применены');
  } finally { await db.end(); }
}

main().catch((error) => {
  // Connection messages can contain credentials; print only a safe failure code.
  console.error('Ошибка миграции базы данных:', error.code || 'MIGRATION_FAILED');
  process.exitCode = 1;
});

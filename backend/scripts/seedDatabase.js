const { createDatabase } = require('../src/db/pool');
const { seedLegacy } = require('../src/db/legacySeed');
const manifest = require('../db/seeds/legacy-manifest.json');

async function main() {
  const db = createDatabase();
  try {
    const result = await db.withTransaction((client) => seedLegacy(client, manifest), { isolation: 'SERIALIZABLE' });
    console.log(JSON.stringify(result, null, 2));
  } finally { await db.end(); }
}

main().catch((error) => {
  console.error('Ошибка загрузки учебных данных:', error.code || 'SEED_FAILED');
  if (error.code === 'SEED_INVALID_MANIFEST') console.error(JSON.stringify(error.details));
  process.exitCode = 1;
});

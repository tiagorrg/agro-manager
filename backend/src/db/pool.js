const { Pool, types } = require('pg');
const { withTransaction } = require('./transaction');

function createDatabase(config = process.env.DATABASE_URL) {
  if (!config) throw new Error('DATABASE_URL is required');
  const poolConfig = typeof config === 'string' ? { connectionString: config } : config;
  const fallbackTypes = poolConfig.types || types;
  const pool = new Pool({
    connectionTimeoutMillis: 3000,
    ...poolConfig,
    // DATE is a calendar value, never a timezone-dependent JS Date.
    // Keep this override local to this pool; NUMERIC retains pg's exact strings.
    types: { getTypeParser: (oid, format) => oid === 1082 && format !== 'binary'
      ? (value) => value : fallbackTypes.getTypeParser(oid, format) },
  });
  // Keep idle failures visible without logging connection data or raw messages.
  pool.on('error', (error) => {
    const code = typeof error.code === 'string' && /^(?:[0-9A-Z]{5}|E[A-Z0-9_]{1,31})$/.test(error.code)
      ? error.code : 'UNKNOWN';
    console.error('PostgreSQL idle connection error:', code);
  });
  return {
    pool,
    query: (text, values) => pool.query(text, values),
    withTransaction: (fn, options) => withTransaction(pool, fn, options),
    end: () => pool.end(),
  };
}

module.exports = { createDatabase };

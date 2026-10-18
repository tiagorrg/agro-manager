const { Pool } = require('pg');
const { withTransaction } = require('./transaction');

function createDatabase(config = process.env.DATABASE_URL) {
  if (!config) throw new Error('DATABASE_URL is required');
  const pool = new Pool({
    connectionTimeoutMillis: 3000,
    ...(typeof config === 'string' ? { connectionString: config } : config),
  });
  // Idle connections can fail independently of a query. The next request
  // reconnects or returns the standard unavailable response.
  pool.on('error', () => {});
  return {
    pool,
    query: (text, values) => pool.query(text, values),
    withTransaction: (fn, options) => withTransaction(pool, fn, options),
    end: () => pool.end(),
  };
}

module.exports = { createDatabase };

const ISOLATIONS = new Set([
  'READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE',
  'REPEATABLE READ READ ONLY', 'SERIALIZABLE READ ONLY',
]);
const RETRYABLE = new Set(['40001', '40P01']);

async function withTransaction(pool, fn, { isolation = 'READ COMMITTED', retries = 2 } = {}) {
  if (!ISOLATIONS.has(isolation)) throw new Error('Unsupported transaction isolation');
  if (!Number.isInteger(retries) || retries < 0) throw new Error('retries must be a non-negative integer');
  const maxAttempts = Math.min(retries + 1, 3);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const client = await pool.connect();
    let releaseError;
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); }
      catch (rollbackError) { releaseError = rollbackError; }
      if (!RETRYABLE.has(error.code) || attempt === maxAttempts || releaseError) throw error;
    } finally {
      client.release(releaseError);
    }
  }
}

module.exports = { withTransaction };

const { randomUUID } = require('node:crypto');
const repository = require('../../repositories/analyticsRepository');

/** Explicit refresh; resolves only after the snapshot and metadata commit together. */
async function refreshAnalytics(db) {
  return db.withTransaction(async (client) => {
    if (!await repository.tryRefreshLock(client)) {
      throw Object.assign(new Error('Обновление аналитического хранилища уже выполняется'), {
        status: 409, code: 'ANALYTICS_REFRESH_RUNNING',
      });
    }
    await repository.replaceSnapshot(client);
    return repository.recordRefresh(client, randomUUID());
  }, { isolation: 'REPEATABLE READ' });
}

module.exports = { refreshAnalytics };

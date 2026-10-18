const { readDataset } = require('../../repositories/exchangeRepository');
const { serializeExchangeXml } = require('./xmlFormat');

function exportDataset(db) {
  return db.withTransaction(async client => serializeExchangeXml(await readDataset(client)), {
    isolation: 'REPEATABLE READ READ ONLY',
  });
}
module.exports = { exportDataset };

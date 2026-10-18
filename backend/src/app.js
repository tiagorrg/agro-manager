const express = require('express');
const cors = require('cors');
const { errorHandler } = require('./middleware/errorHandler');

function createApp({ db }) {
  const app = express();
  app.locals.db = db;
  app.use(cors());
  app.use('/data-exchange', require('./routes/dataExchange'));
  app.use(express.json({ limit: '15mb' }));

  app.use('/fields', require('./routes/fields'));
  app.use('/crops', require('./routes/crops'));
  app.use('/seasons', require('./routes/seasons'));
  app.use('/plantings', require('./routes/plantings'));
  app.use('/equipment', require('./routes/equipment'));
  app.use('/operation-types', require('./routes/operationTypes'));
  app.use('/operations', require('./routes/operations'));
  app.use('/harvests', require('./routes/harvests'));
  app.use('/dashboard', require('./routes/dashboard'));
  app.use('/reports', require('./routes/reports'));
  app.use('/analytics', require('./routes/analytics'));
  app.use('/recommendations', require('./routes/recommendations'));
  app.use('/documents', require('./routes/documents'));

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/health/db', async (req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };

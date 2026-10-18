const { createApp } = require('./app');
const { createDatabase } = require('./db/pool');

const db = createDatabase();
const PORT = process.env.PORT || 3001;

const server = createApp({ db }).listen(PORT, () => {
  console.log(`API сервер запущен на http://localhost:${PORT}`);
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  server.close(async (error) => {
    try { await db.end(); }
    catch { process.exitCode = 1; }
    if (error) process.exitCode = 1;
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

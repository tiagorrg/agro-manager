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
  // Give in-flight HTTP requests 2 seconds, then release unfinished connections.
  // server.close stops accepting first; its callback still owns pool cleanup.
  const drainTimer = setTimeout(() => server.closeAllConnections(), 2000);
  drainTimer.unref();
  server.close(async (error) => {
    clearTimeout(drainTimer);
    try { await db.end(); }
    catch { process.exitCode = 1; }
    if (error) process.exitCode = 1;
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

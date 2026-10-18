/* Test-only supervisor. No control endpoints are added to the production Express app. */
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { randomUUID } = require("node:crypto");
const root = path.resolve(__dirname, "..");
const statePath = path.join(root, ".tmp/postgresql-e2e.json");
const socketPath = path.join(root, ".tmp/postgresql-e2e.sock");

async function restartOwnedBackend() {
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  if (state.socket !== socketPath || typeof state.token !== "string")
    throw new Error("Invalid E2E supervisor identity");
  await new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath);
    let text = "";
    socket.setTimeout(20000, () =>
      socket.destroy(new Error("Restart timed out")),
    );
    socket.on("connect", () =>
      socket.write(
        JSON.stringify({ command: "restart", token: state.token }) + "\n",
      ),
    );
    socket.on("data", (chunk) => {
      text += chunk;
    });
    socket.on("error", reject);
    socket.on("end", () => {
      try {
        const result = JSON.parse(text);
        if (result.ok) resolve();
        else reject(new Error(result.error));
      } catch (error) {
        reject(error);
      }
    });
  });
}

/** Owns all transitions; shutdown cancels future spawns and awaits pending I/O before cleanup. */
function createBackendSupervisor({
  prepare,
  spawnWorker,
  waitUntilReady,
  stopWorker,
  cleanup,
  signals = process,
  onUnexpectedExit,
  onShutdownError,
}) {
  const cancellation = new AbortController();
  const expectedStops = new WeakSet();
  const stopPromises = new WeakMap();
  let child = null,
    ready = false,
    started = false,
    stopping = false;
  let pending = Promise.resolve();
  let shutdownPromise;

  function stopOwned(worker) {
    if (stopPromises.has(worker)) return stopPromises.get(worker);
    expectedStops.add(worker);
    const stopped = Promise.resolve()
      .then(() => stopWorker(worker))
      .finally(() => {
        if (child === worker) child = null;
      });
    stopPromises.set(worker, stopped);
    return stopped;
  }
  function shutdown() {
    if (shutdownPromise) return shutdownPromise;
    // This happens synchronously when a signal arrives, before pending reset/stop can resume.
    stopping = true;
    ready = false;
    cancellation.abort();
    const stopped = child ? stopOwned(child) : Promise.resolve();
    shutdownPromise = (async () => {
      const [stopResult] = await Promise.allSettled([stopped, pending]);
      try {
        await cleanup();
      } finally {
        signals.off("SIGINT", handleSignal);
        signals.off("SIGTERM", handleSignal);
      }
      if (stopResult.status === "rejected") throw stopResult.reason;
    })();
    return shutdownPromise;
  }
  function handleSignal() {
    void shutdown().catch(onShutdownError);
  }
  signals.on("SIGINT", handleSignal);
  signals.on("SIGTERM", handleSignal);

  function enqueue(transition) {
    const operation = pending.then(() => (stopping ? false : transition()));
    // Shutdown waits for the internal transition, not its public failure-cleanup continuation.
    pending = operation.catch(() => {});
    return operation.catch(async (error) => {
      if (stopping) return false;
      try {
        await shutdown();
      } catch (cleanupError) {
        onShutdownError(cleanupError);
      }
      throw error;
    });
  }
  async function launch() {
    if (stopping) return false;
    const owned = spawnWorker();
    child = owned;
    owned.once("exit", (code) => {
      if (child !== owned || expectedStops.has(owned) || stopping) return;
      child = null;
      onUnexpectedExit(code);
      void shutdown().catch(onShutdownError);
    });
    owned.once("error", (error) => {
      if (stopping) return;
      onUnexpectedExit(error.code || "SPAWN_FAILED");
      void shutdown().catch(onShutdownError);
    });
    await waitUntilReady(owned, cancellation.signal);
    if (stopping) return false;
    ready = true;
    return true;
  }
  return {
    get stopping() {
      return stopping;
    },
    get ready() {
      return ready;
    },
    start() {
      if (stopping) return Promise.resolve(false);
      if (started)
        return Promise.reject(new Error("Supervisor already started"));
      started = true;
      return enqueue(async () => {
        await prepare(cancellation.signal);
        return stopping ? false : launch();
      });
    },
    restart() {
      if (stopping) return Promise.resolve(false);
      if (!ready)
        return Promise.reject(
          new Error("Test backend is not ready to restart"),
        );
      ready = false;
      return enqueue(async () => {
        if (child) await stopOwned(child);
        return stopping ? false : launch();
      });
    },
    shutdown,
  };
}

async function stopWorker(worker) {
  if (worker.exitCode !== null || worker.signalCode || !worker.pid) return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.kill("SIGKILL");
      reject(new Error("Owned backend did not stop"));
    }, 10000);
    worker.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    worker.kill("SIGTERM");
  });
}
async function waitUntilReady(worker, signal) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    if (worker.exitCode !== null || worker.signalCode)
      throw new Error("Test backend failed");
    try {
      const response = await fetch("http://127.0.0.1:3310/health/db", {
        signal,
      });
      if (response.ok) {
        await response.arrayBuffer();
        return;
      }
      await response.arrayBuffer();
    } catch (error) {
      if (signal.aborted) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("Test backend readiness timed out");
}
async function main() {
  // Reading env never selects the main DATABASE_URL for a test process.
  const envFile = path.join(root, "backend/.env.local");
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  const {
    resetTestDatabase,
    closeTestDatabase,
  } = require("../backend/test/helpers/testDatabase");
  const { seedLegacy } = require("../backend/src/db/legacySeed");
  const manifest = require("../backend/db/seeds/legacy-manifest.json");
  const token = randomUUID();
  const connections = new Set();
  let lifecycle;
  const controller = net.createServer((socket) => {
    connections.add(socket);
    socket.once("close", () => connections.delete(socket));
    let input = "",
      handled = false;
    socket.setTimeout(20000, () => socket.destroy());
    socket.on("data", async (chunk) => {
      if (handled) return;
      input += chunk;
      if (!input.includes("\n")) return;
      handled = true;
      try {
        const command = JSON.parse(input);
        if (
          command.token !== token ||
          command.command !== "restart" ||
          !lifecycle.ready ||
          lifecycle.stopping
        )
          throw new Error("Rejected test supervisor command");
        const restarted = await lifecycle.restart();
        if (!socket.destroyed)
          socket.end(
            JSON.stringify({
              ok: restarted,
              error: restarted ? undefined : "Supervisor stopped",
            }),
          );
      } catch (error) {
        if (!socket.destroyed)
          socket.end(JSON.stringify({ ok: false, error: error.message }));
      }
    });
    socket.on("error", () => {});
  });
  async function cleanup() {
    // Pending preparation/restart has settled before controller identity is removed.
    for (const socket of connections) socket.destroy();
    if (controller.listening)
      await new Promise((resolve, reject) =>
        controller.close((error) => (error ? reject(error) : resolve())),
      );
    if (
      fs.existsSync(statePath) &&
      JSON.parse(fs.readFileSync(statePath, "utf8")).token === token
    )
      fs.unlinkSync(statePath);
  }
  async function prepare(signal) {
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    if (fs.existsSync(socketPath)) {
      const old = JSON.parse(fs.readFileSync(statePath, "utf8"));
      const stat = fs.lstatSync(socketPath);
      if (
        old.socket !== socketPath ||
        typeof old.token !== "string" ||
        !stat.isSocket() ||
        stat.uid !== process.getuid()
      )
        throw new Error("Unknown E2E socket owner");
      await new Promise((resolve, reject) => {
        const probe = net.createConnection(socketPath);
        probe.on("connect", () => {
          probe.destroy();
          reject(new Error("E2E supervisor already active"));
        });
        probe.on("error", (error) =>
          error.code === "ECONNREFUSED" ? resolve() : reject(error),
        );
      });
      signal.throwIfAborted();
      fs.unlinkSync(socketPath);
      fs.unlinkSync(statePath);
    }
    signal.throwIfAborted();
    await new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.once("error", reject);
      probe.listen(3310, "127.0.0.1", () => probe.close(resolve));
    });
    signal.throwIfAborted();
    await new Promise((resolve, reject) => {
      controller.once("error", reject);
      controller.listen(socketPath, resolve);
    });
    signal.throwIfAborted();
    fs.chmodSync(socketPath, 0o600);
    fs.writeFileSync(statePath, JSON.stringify({ socket: socketPath, token }), {
      mode: 0o600,
    });
    // Existing helper validates URL AND actual _test database before destructive statements.
    try {
      const db = await resetTestDatabase();
      signal.throwIfAborted();
      await db.withTransaction((client) => seedLegacy(client, manifest), {
        isolation: "SERIALIZABLE",
      });
    } finally {
      await closeTestDatabase();
    }
  }
  lifecycle = createBackendSupervisor({
    prepare,
    cleanup,
    stopWorker,
    waitUntilReady,
    spawnWorker: () =>
      spawn(process.execPath, [__filename, "--backend"], {
        cwd: root,
        env: {
          ...process.env,
          DATABASE_URL: process.env.TEST_DATABASE_URL,
          PORT: "3310",
        },
        stdio: "inherit",
      }),
    onUnexpectedExit: (code) => {
      console.error("Owned test backend exited:", code);
      process.exitCode = 1;
    },
    onShutdownError: (error) => {
      console.error("E2E shutdown failed:", error.code || error.message);
      process.exitCode = 1;
    },
  });
  if (await lifecycle.start())
    console.log(
      "Owned PostgreSQL E2E backend ready on 3310 (verified _test DB)",
    );
}
module.exports = { restartOwnedBackend, createBackendSupervisor };
async function backendWorker() {
  const value = process.env.TEST_DATABASE_URL;
  const url = new URL(value);
  const name = decodeURIComponent(url.pathname.slice(1));
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !/^[a-zA-Z0-9_]+_test$/.test(name) ||
    url.searchParams.has("database") ||
    url.searchParams.has("dbname")
  )
    throw new Error("Unsafe test worker database");
  const { createDatabase } = require("../backend/src/db/pool");
  const { createApp } = require("../backend/src/app");
  const db = createDatabase(value);
  const actual = (await db.query("SELECT current_database() AS name")).rows[0]
    .name;
  if (actual !== name || !actual.endsWith("_test")) {
    await db.end();
    throw new Error("Unsafe actual test worker database");
  }
  const server = createApp({ db }).listen(3310, "127.0.0.1");
  let closing = false;
  function stop() {
    if (closing) return;
    closing = true;
    server.close(async () => {
      try {
        await db.end();
        process.exit(0);
      } catch {
        process.exit(1);
      }
    });
    server.closeAllConnections();
  }
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
if (require.main === module)
  (process.argv.includes("--backend") ? backendWorker() : main()).catch(
    (error) => {
      console.error("E2E startup failed:", error.code || error.message);
      process.exit(1);
    },
  );

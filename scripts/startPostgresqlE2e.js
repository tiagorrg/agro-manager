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
      } catch (e) {
        reject(e);
      }
    });
  });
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
  // This helper validates requested AND actual database names before any destructive statement.
  const token = randomUUID();
  let child;
  let stopping = false;
  let restarting = false;
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  async function stopChild() {
    if (!child || child.exitCode !== null) return;
    const owned = child;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        owned.kill("SIGKILL");
        reject(new Error("Owned backend did not stop"));
      }, 10000);
      owned.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      owned.kill("SIGTERM");
    });
  }
  async function startChild() {
    child = spawn(process.execPath, [__filename, "--backend"], {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        PORT: "3310",
      },
      stdio: "inherit",
    });
    child.on("exit", (code) => {
      if (!stopping && !restarting) {
        console.error("Owned test backend exited:", code);
        process.exitCode = 1;
        void shutdown();
      }
    });
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error("Test backend failed");
      try {
        const response = await fetch("http://127.0.0.1:3310/health/db");
        if (response.ok) {
          await response.arrayBuffer();
          return;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error("Test backend readiness timed out");
  }
  const controller = net.createServer((socket) => {
    let input = "";
    socket.setTimeout(20000, () => socket.destroy());
    socket.on("data", async (chunk) => {
      input += chunk;
      if (!input.includes("\n")) return;
      try {
        const command = JSON.parse(input);
        if (
          command.token !== token ||
          command.command !== "restart" ||
          restarting ||
          stopping
        )
          throw new Error("Rejected test supervisor command");
        restarting = true;
        await stopChild();
        await startChild();
        socket.end(JSON.stringify({ ok: true }));
      } catch (e) {
        socket.end(JSON.stringify({ ok: false, error: e.message }));
      } finally {
        restarting = false;
      }
    });
    socket.on("error", () => {});
  });
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    try {
      await stopChild();
    } catch {
      process.exitCode = 1;
    }
    await new Promise((resolve) => controller.close(resolve));
    if (
      fs.existsSync(statePath) &&
      JSON.parse(fs.readFileSync(statePath, "utf8")).token === token
    )
      fs.unlinkSync(statePath);
  }
  // Acquire the test supervisor identity and check the fixed port BEFORE resetting a DB.
  // Interrupted Playwright runs can leave our socket file after the process has exited.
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
      probe.on("error", (e) => {
        if (e.code === "ECONNREFUSED") resolve();
        else reject(e);
      });
    });
    fs.unlinkSync(socketPath);
    fs.unlinkSync(statePath);
  }
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(3310, "127.0.0.1", () => probe.close(resolve));
  });
  await new Promise((resolve, reject) => {
    controller.once("error", reject);
    controller.listen(socketPath, resolve);
  });
  fs.chmodSync(socketPath, 0o600);
  fs.writeFileSync(statePath, JSON.stringify({ socket: socketPath, token }), {
    mode: 0o600,
  });
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  const db = await resetTestDatabase();
  try {
    await db.withTransaction((client) => seedLegacy(client, manifest), {
      isolation: "SERIALIZABLE",
    });
  } finally {
    await closeTestDatabase();
  }
  await startChild();
  console.log("Owned PostgreSQL E2E backend ready on 3310 (verified _test DB)");
}
module.exports = { restartOwnedBackend };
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

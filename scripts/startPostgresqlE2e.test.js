const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createBackendSupervisor } = require("./startPostgresqlE2e");
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function fixture(overrides = {}) {
  const signals = new EventEmitter(),
    workers = [],
    stops = [],
    errors = [];
  let cleanups = 0;
  const supervisor = createBackendSupervisor({
    signals,
    prepare: async () => {},
    spawnWorker: () => {
      const worker = new EventEmitter();
      workers.push(worker);
      return worker;
    },
    waitUntilReady: async () => {},
    stopWorker: async (worker) => {
      stops.push(worker);
      worker.emit("exit", 0);
    },
    cleanup: async () => {
      cleanups++;
    },
    onUnexpectedExit: (value) => errors.push(value),
    onShutdownError: (error) => errors.push(error),
    ...overrides,
  });
  return {
    supervisor,
    signals,
    workers,
    stops,
    errors,
    get cleanups() {
      return cleanups;
    },
  };
}
for (const stage of ["reset", "seed"])
  test(`SIGTERM during pending ${stage} waits for preparation cleanup and never spawns`, async () => {
    const entered = deferred(),
      prepared = deferred();
    const f = fixture({
      prepare: async () => {
        entered.resolve();
        await prepared.promise;
      },
    });
    const started = f.supervisor.start();
    await entered.promise;
    f.signals.emit("SIGTERM");
    assert.equal(f.supervisor.stopping, true);
    assert.equal(f.cleanups, 0);
    assert.equal(f.workers.length, 0);
    prepared.resolve();
    assert.equal(await started, false);
    await f.supervisor.shutdown();
    assert.equal(f.workers.length, 0);
    assert.equal(f.cleanups, 1);
    assert.equal(f.signals.listenerCount("SIGTERM"), 0);
    assert.deepEqual(f.errors, []);
  });
test("SIGTERM while restart waits for old worker exit prevents replacement and shares shutdown", async () => {
  const stopEntered = deferred(),
    oldStopped = deferred();
  const stopCalls = [];
  const f = fixture({
    stopWorker: async (worker) => {
      stopCalls.push(worker);
      stopEntered.resolve();
      await oldStopped.promise;
      worker.emit("exit", 0);
    },
  });
  assert.equal(await f.supervisor.start(), true);
  const restart = f.supervisor.restart();
  await stopEntered.promise;
  f.signals.emit("SIGTERM");
  const shutdown = f.supervisor.shutdown();
  oldStopped.resolve();
  assert.equal(await restart, false);
  await shutdown;
  assert.equal(f.workers.length, 1);
  assert.equal(stopCalls.length, 1);
  assert.equal(f.cleanups, 1);
  assert.deepEqual(f.errors, []);
});
test("SIGTERM during replacement readiness aborts its wait and stops that owned replacement", async () => {
  const replacementEntered = deferred();
  let waits = 0;
  const f = fixture({
    waitUntilReady: async (worker, signal) => {
      if (++waits === 1) return;
      replacementEntered.resolve();
      await new Promise((resolve, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    },
  });
  await f.supervisor.start();
  const restart = f.supervisor.restart();
  await replacementEntered.promise;
  f.signals.emit("SIGTERM");
  assert.equal(await restart, false);
  await f.supervisor.shutdown();
  assert.equal(f.workers.length, 2);
  assert.equal(f.stops.length, 2);
  assert.equal(f.cleanups, 1);
  assert.deepEqual(f.errors, []);
});
test("preparation failure cleans controller identity and removes signal handlers without a child", async () => {
  const f = fixture({
    prepare: async () => {
      throw new Error("seed failed");
    },
  });
  await assert.rejects(f.supervisor.start(), /seed failed/);
  assert.equal(f.workers.length, 0);
  assert.equal(f.cleanups, 1);
  assert.equal(f.signals.listenerCount("SIGINT"), 0);
});
test("readiness failure stops the spawned worker before cleaning controller state", async () => {
  const f = fixture({
    waitUntilReady: async () => {
      throw new Error("readiness failed");
    },
  });
  await assert.rejects(f.supervisor.start(), /readiness failed/);
  assert.equal(f.workers.length, 1);
  assert.equal(f.stops.length, 1);
  assert.equal(f.cleanups, 1);
});
test("unexpected worker exit shuts down controller and late restart cannot spawn", async () => {
  const f = fixture();
  await f.supervisor.start();
  f.workers[0].emit("exit", 1);
  await f.supervisor.shutdown();
  assert.deepEqual(f.errors, [1]);
  assert.equal(await f.supervisor.restart(), false);
  assert.equal(f.workers.length, 1);
  assert.equal(f.cleanups, 1);
});
test("repeated shutdown stops and cleans exactly once", async () => {
  const f = fixture();
  await f.supervisor.start();
  await Promise.all([f.supervisor.shutdown(), f.supervisor.shutdown()]);
  assert.equal(f.stops.length, 1);
  assert.equal(f.cleanups, 1);
  assert.equal(await f.supervisor.restart(), false);
});

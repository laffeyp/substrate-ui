// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Exercises production daemon readiness with real stand-in children.
// Covers early exit, diagnostic text, the health-probe race and successful startup.

import assert from "node:assert/strict";
import type { SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { createRequire, Module } from "node:module";
import { test, type TestContext } from "node:test";
import { Signal } from "../../signals.gen";
import {
  HEALTH_TIMEOUT_MS,
  pollHealth,
  READBACK_TIMEOUT_MS,
  waitForPortReadback,
} from "../daemon_readiness";

const load = createRequire(__filename);
const childProcess = load("node:child_process") as typeof import("node:child_process");
const spawnChild = childProcess.spawn;
const failureLine = "another daemon already owns the store at /stand-in-store";
const refusal = `
  process.stderr.write(${JSON.stringify(`first stderr line\n${failureLine}\n \n`)});
  process.exitCode = 3;
`;

function launchStandIn(context: TestContext, source: string) {
  const electronPath = load.resolve("electron");
  const previousElectron = load.cache[electronPath];
  const electronShell = new Module(electronPath);
  electronShell.exports = {
    app: { isPackaged: false },
    BrowserWindow: { getAllWindows: () => [] },
  };
  load.cache[electronPath] = electronShell;
  const tracePath = load.resolve("../trace/trace");
  const trace = load(tracePath) as typeof import("../trace/trace");
  const traceModule = load.cache[tracePath];
  const signals: Parameters<typeof trace.traceEmit>[] = [];
  const traceEmit: typeof trace.traceEmit = (...record) => {
    signals.push(record);
    trace.traceEmit(...record);
  };
  const traceCapture = new Module(tracePath);
  traceCapture.exports = { ...trace, traceEmit };
  load.cache[tracePath] = traceCapture;
  const daemonPath = load.resolve("../daemon_process");
  const daemon = load(daemonPath) as typeof import("../daemon_process");
  const spawn = context.mock.method(
    childProcess,
    "spawn",
    (_command: string, _arguments: string[], options: SpawnOptions) =>
      spawnChild(process.execPath, ["-e", source], { ...options, cwd: process.cwd() }),
  );
  const deaths: unknown[] = [];
  const startupFailure = daemon.spawnDaemon(
    {},
    () => false,
    (code, signal) => deaths.push([code, signal]),
  );
  const child = spawn.mock.calls[0].result;
  assert.ok(child);
  const closed = once(child, "close") as Promise<[number | null, string | null]>;
  context.after(async () => {
    child.kill();
    await closed;
    delete load.cache[daemonPath];
    load.cache[tracePath] = traceModule;
    if (previousElectron) load.cache[electronPath] = previousElectron;
    else delete load.cache[electronPath];
  });
  return {
    child,
    closed,
    deaths,
    signals,
    markDaemonUp: () => daemon.markDaemonUp(startupFailure),
    waitForHealth: (port: number) =>
      pollHealth(port, Date.now() + HEALTH_TIMEOUT_MS, startupFailure),
    waitForPort: () =>
      waitForPortReadback(daemon.daemonPort, Date.now() + READBACK_TIMEOUT_MS, startupFailure),
  };
}

async function assertStartupFailure(
  context: TestContext,
  readiness: () => Promise<unknown>,
  closed: Promise<[number | null, string | null]>,
  expectedReason: string | RegExp,
) {
  const started = performance.now();
  await assert.rejects(readiness, (failure: unknown) => {
    assert.ok(failure instanceof Error);
    const elapsed = performance.now() - started;
    context.diagnostic(`readiness rejected after ${elapsed.toFixed(1)} ms: ${failure.message}`);
    if (typeof expectedReason === "string") assert.equal(failure.message, expectedReason);
    else assert.match(failure.message, expectedReason);
    assert.ok(elapsed < 1_000, `readiness took ${elapsed.toFixed(1)} ms`);
    return true;
  });
  assert.deepEqual(await closed, [3, null]);
  context.diagnostic("stand-in exited with code 3");
}

void test("a daemon refusal promptly reports the final nonempty stderr line", async (context) => {
  const standIn = launchStandIn(context, refusal);
  await assertStartupFailure(context, standIn.waitForPort, standIn.closed, failureLine);
  assert.deepEqual(standIn.deaths, []);
  const signals = standIn.signals;
  assert.deepEqual(signals, [
    [Signal.SERVER_SPAWNED, { pid: standIn.child.pid, packaged: false }],
    [Signal.SERVER_EXITED, { code: 3, signal: null, expected: false }],
  ]);
  context.diagnostic(`startup refusal trace: ${JSON.stringify(signals)}`);
});

void test("readiness started after the child closes still receives the refusal", async (context) => {
  const standIn = launchStandIn(context, refusal);
  await standIn.closed;
  await assertStartupFailure(context, standIn.waitForPort, standIn.closed, failureLine);
});

void test("a silent early exit promptly reports the exit code", async (context) => {
  const standIn = launchStandIn(context, "process.exitCode = 3;");
  await assertStartupFailure(context, standIn.waitForPort, standIn.closed, /exit.*code 3/);
});

void test("an exit during the health check still reports the daemon refusal", async (context) => {
  const standIn = launchStandIn(
    context,
    `
    const server = require("node:http").createServer(() => {
      process.stderr.write(${JSON.stringify(`${failureLine}\n`)}, () => process.exit(3));
    });
    server.listen(0, "127.0.0.1", () => console.log("substrate-ui port=" + server.address().port));
  `,
  );
  const port = await standIn.waitForPort();
  const waitForHealth = () => standIn.waitForHealth(port);
  await assertStartupFailure(context, waitForHealth, standIn.closed, failureLine);
  assert.deepEqual(standIn.deaths, []);
});

void test("readiness succeeds and a later exit reaches died-in-use", async (context) => {
  const standIn = launchStandIn(
    context,
    `
    const server = require("node:http").createServer((_, response) => response.end("ready"));
    server.listen(0, "127.0.0.1", () => console.log("substrate-ui port=" + server.address().port));
  `,
  );
  const port = await standIn.waitForPort();
  assert.ok(port > 0);
  await standIn.waitForHealth(port);
  await standIn.markDaemonUp();
  standIn.child.kill();
  assert.deepEqual(await standIn.closed, [null, "SIGTERM"]);
  assert.deepEqual(standIn.deaths, [[null, "SIGTERM"]]);
  context.diagnostic(`port ${port} answered health; post-start SIGTERM reached died-in-use`);
});

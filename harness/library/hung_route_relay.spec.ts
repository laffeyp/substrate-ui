// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import * as net from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { POOL_STATS_DIR_ENV } from "../../electron/window_host/requests";
import { plantHang } from "../shakeout/lib/window_load";
import type { Launch } from "./launch";
import { scratchDir } from "./scratch_folders";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until(done: () => boolean): Promise<void> {
  for (let tick = 0; tick < 200 && !done(); tick++) await wait(10);
  assert.ok(done(), "the relay did not take the daemon's socket in 2 s");
}

async function holdOneRequest(
  statsDir: string | null,
): Promise<{ described: string; stats: string }> {
  const state = scratchDir("hang-");
  const sock = join(state, "daemon.sock");
  const daemon = net.createServer((client) => {
    client.on("data", () => client.end("HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\n{}"));
  });
  await new Promise<void>((resolve) => daemon.listen(sock, resolve));
  process.env.LOAD_PLANT_HANG = "1";
  if (statsDir === null) delete process.env[POOL_STATS_DIR_ENV];
  else process.env[POOL_STATS_DIR_ENV] = statsDir;
  const plant = plantHang({ state } as Launch);
  assert.ok(plant, "LOAD_PLANT_HANG=1 returned no relay");
  await until(() => existsSync(`${sock}.real`));
  const client = net.connect(sock);
  client.on("error", () => undefined);
  let answered = false;
  client.on("data", () => {
    answered = true;
  });
  client.write("GET /api/session HTTP/1.1\r\nHost: daemon\r\n\r\n");
  await wait(150);
  assert.equal(answered, false, "the held route was answered");
  const described = plant.describe();
  plant.stop();
  client.destroy();
  daemon.close();
  const file = join(statsDir ?? state, "daemon.json");
  return { described, stats: existsSync(file) ? readFileSync(file, "utf8") : "" };
}

void test("the relay holds LOAD_PLANT_HANG's route and names the held request", async () => {
  const held = await holdOneRequest(null);
  assert.match(held.described, /GET \/api\/session[^;]*held/);
  assert.match(held.described, /1 request\(s\)/);
});

void test("with SUBSTRATE_POOL_STATS_DIR set the same relay names it and writes the daemon's peaks", async () => {
  const held = await holdOneRequest(scratchDir("hang-stats-"));
  assert.match(held.described, /GET \/api\/session[^;]*held/);
  assert.match(held.described, /1 request\(s\)/);
  assert.equal((JSON.parse(held.stats) as { requestsTotal: number }).requestsTotal, 1);
});

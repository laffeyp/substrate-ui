// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const REPO_ROOT = join(__dirname, "..", "..");
const RUNS = join(REPO_ROOT, "runs", "packaged");
const record = process.env.DRAWFREE_RECORD;

function savedProfiles(): string[] {
  if (!existsSync(RUNS)) return [];
  return readdirSync(RUNS)
    .filter((name) => name.startsWith("sprint-724"))
    .flatMap((name) => {
      const folder = join(RUNS, name);
      return existsSync(folder) && readdirSync(folder).length > 0
        ? readdirSync(folder)
            .filter((file) => file.endsWith(".cpuprofile"))
            .map((file) => join(folder, file))
        : [];
    });
}

void test(
  "fold_frame_profile exits 0 and saves its profile when runs/packaged/sprint-724 is absent",
  { skip: record ? false : "DRAWFREE_RECORD=<a record drawing_thread_free kept> is required" },
  () => {
    assert.equal(existsSync(join(RUNS, "sprint-724")), false, "runs/packaged/sprint-724 exists");
    const before = new Set(savedProfiles());
    const done = spawnSync("npx", ["tsx", "harness/shakeout/fold_frame_profile.ts"], {
      cwd: REPO_ROOT,
      env: { ...process.env, PROFILE_FRAMES: "2" },
      encoding: "utf8",
    });
    assert.equal(done.status, 0, done.stderr.slice(-600));
    assert.ok(
      savedProfiles().some((file) => !before.has(file)),
      "no .cpuprofile was saved",
    );
  },
);

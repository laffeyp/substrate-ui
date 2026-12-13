// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { copyPersonState } from "./person_state";
import { scratchDir } from "./scratch_folders";

function personState(): string {
  const source = scratchDir("person-state-source-");
  mkdirSync(join(source, "sessions", "one"), { recursive: true });
  writeFileSync(join(source, "sessions", "one", "events-1.jsonl"), "{}\n");
  writeFileSync(join(source, "recent-workspaces.json"), '["/work"]');
  writeFileSync(join(source, "recent-workspaces.json.bak-2026-10-01"), "[]");
  mkdirSync(join(source, "bash"), { recursive: true });
  writeFileSync(join(source, "bash", "task.out"), "output");
  mkdirSync(join(source, "memory"), { recursive: true });
  writeFileSync(join(source, "memory", "note.md"), "note");
  writeFileSync(join(source, "daemon.sock"), "");
  return source;
}

function listing(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .sort()
    .map((name) => `${name} ${statSync(join(folder, name)).mtimeMs}`);
}

void test("copyPersonState copies the sessions folder and the recent workspaces file, nothing else", () => {
  const source = personState();
  const target = scratchDir("person-state-target-");
  copyPersonState(source, target);
  assert.deepEqual(readdirSync(target).sort(), ["recent-workspaces.json", "sessions"]);
  assert.equal(readFileSync(join(target, "sessions", "one", "events-1.jsonl"), "utf8"), "{}\n");
  assert.equal(readFileSync(join(target, "recent-workspaces.json"), "utf8"), '["/work"]');
});

void test("copyPersonState leaves the source's names and change times as they were", () => {
  const source = personState();
  const before = listing(source);
  copyPersonState(source, scratchDir("person-state-target-"));
  assert.deepEqual(listing(source), before);
});

void test("copyPersonState takes what exists when the source has no sessions folder", () => {
  const source = scratchDir("person-state-source-");
  writeFileSync(join(source, "recent-workspaces.json"), "[]");
  const target = scratchDir("person-state-target-");
  copyPersonState(source, target);
  assert.deepEqual(readdirSync(target), ["recent-workspaces.json"]);
});

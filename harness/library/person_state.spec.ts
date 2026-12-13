// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { copyPersonState, sourceStateFolder } from "./person_state";
import { scratchDir } from "./scratch_folders";

const OUTSIDE = "/projects/outside";

function writeJson(path: string, value: unknown): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2));
}

function readManifest(path: string): { record_root: string; workspace: string } {
  return JSON.parse(readFileSync(path, "utf8")) as { record_root: string; workspace: string };
}

function manifest(source: string, name: string, extra: Record<string, unknown> = {}): unknown {
  return {
    session_id: name,
    record_root: join(source, "sessions", name, "record"),
    workspace: join(source, "sandbox", name),
    composite_of: null,
    seed: "",
    ...extra,
  };
}

function madeUpState(): string {
  const source = realpathSync(scratchDir("person-state-source-"));
  writeJson(join(source, "sessions", "s_one", "manifest.json"), manifest(source, "s_one"));
  writeJson(
    join(source, "sessions", "s_child", "manifest.json"),
    manifest(source, "s_child", { composite_of: "s_one", workspace: OUTSIDE }),
  );
  writeJson(join(source, "sessions", "s_one", "record", "manifest.json"), {
    hot_segment: "events-000001.open.jsonl",
    sealed_segments: [],
  });
  writeFileSync(
    join(source, "sessions", "s_one", "record", "events-000001.open.jsonl"),
    `{"kind":"ToolReturned","payload":{"text":"wrote ${source}/sandbox/s_one/a.txt"}}\n`,
  );
  writeJson(join(source, "sessions", "by-name.json"), { first: "s_one" });
  writeJson(join(source, "recent-workspaces.json"), [join(source, "sandbox", "s_one"), OUTSIDE]);
  writeFileSync(join(source, "recent-workspaces.json.bak-2026-10-01"), "[]");
  mkdirSync(join(source, "bash"), { recursive: true });
  writeFileSync(join(source, "bash", "task.out"), "output");
  mkdirSync(join(source, "memory"), { recursive: true });
  writeFileSync(join(source, "memory", "note.md"), "note");
  writeFileSync(join(source, "daemon.sock"), "");
  return source;
}

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, inner]) => [key, ...strings(inner)]);
  return [];
}

function pathsUnder(folder: string, root: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(folder, { recursive: true, encoding: "utf8" })) {
    if (!name.endsWith(".json")) continue;
    const parsed: unknown = JSON.parse(readFileSync(join(folder, name), "utf8"));
    found.push(...strings(parsed).filter((text) => text.includes(root)));
  }
  return found;
}

function listing(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .sort()
    .map((name) => {
      const info = statSync(join(folder, name));
      const content = info.isFile()
        ? createHash("sha256")
            .update(readFileSync(join(folder, name)))
            .digest("hex")
        : "";
      return `${name} ${info.size} ${info.mtimeMs} ${content}`;
    });
}

void test("copyPersonState copies the sessions folder and the recent workspaces file, nothing else", () => {
  const source = madeUpState();
  const target = scratchDir("person-state-target-");
  copyPersonState(source, target);
  assert.deepEqual(readdirSync(target).sort(), ["recent-workspaces.json", "sessions"]);
  assert.equal(
    readFileSync(join(target, "sessions", "s_one", "record", "manifest.json"), "utf8"),
    readFileSync(join(source, "sessions", "s_one", "record", "manifest.json"), "utf8"),
  );
});

void test("copyPersonState leaves no path under the source in a copied json file, and keeps the paths outside it", () => {
  const source = madeUpState();
  const target = scratchDir("person-state-target-");
  copyPersonState(source, target);
  assert.deepEqual(pathsUnder(target, source), []);
  const one = readManifest(join(target, "sessions", "s_one", "manifest.json"));
  assert.equal(one.record_root, join(target, "sessions", "s_one", "record"));
  assert.equal(one.workspace, join(target, "sandbox", "s_one"));
  const child = readManifest(join(target, "sessions", "s_child", "manifest.json"));
  assert.equal(child.workspace, OUTSIDE);
  assert.deepEqual(JSON.parse(readFileSync(join(target, "recent-workspaces.json"), "utf8")), [
    join(target, "sandbox", "s_one"),
    OUTSIDE,
  ]);
});

void test("copyPersonState rewrites a manifest that names the source by its real path when the source is given by a link", () => {
  const source = madeUpState();
  const link = join(scratchDir("person-state-link-"), "state");
  symlinkSync(source, link);
  const target = scratchDir("person-state-target-");
  copyPersonState(link, target);
  assert.deepEqual(pathsUnder(target, source), []);
  assert.deepEqual(pathsUnder(target, link), []);
});

void test("copyPersonState stops with the path when a manifest holds a source path inside text", () => {
  const source = madeUpState();
  const inside = `${source}/sandbox/s_one`;
  writeJson(
    join(source, "sessions", "s_one", "manifest.json"),
    manifest(source, "s_one", { seed: `look in ${inside} now` }),
  );
  assert.throws(
    () => copyPersonState(source, scratchDir("person-state-target-")),
    (error: Error) => error.message.includes(inside),
  );
});

void test("copyPersonState stops with the path when a copied link points under the source", () => {
  const source = madeUpState();
  const pointed = join(source, "bash");
  symlinkSync(pointed, join(source, "sessions", "s_one", "link"));
  assert.throws(
    () => copyPersonState(source, scratchDir("person-state-target-")),
    (error: Error) => error.message.includes(pointed),
  );
});

void test("copyPersonState leaves the source's names, sizes, change times and contents as they were", () => {
  const source = madeUpState();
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

void test("sourceStateFolder refuses to name a folder the caller did not give", () => {
  assert.throws(() => sourceStateFolder({}), /PROBE_STATE_SOURCE/);
  assert.throws(
    () => sourceStateFolder({ PROBE_STATE_SOURCE: join(scratchDir("person-state-"), "absent") }),
    /PROBE_STATE_SOURCE/,
  );
});

void test("sourceStateFolder returns the folder the caller gave", () => {
  const folder = scratchDir("person-state-source-");
  assert.equal(sourceStateFolder({ PROBE_STATE_SOURCE: folder }), resolve(folder));
});

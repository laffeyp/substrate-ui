// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Drive the service host in its own Node process with a controlled umask and record append.
// Run: npx tsx --test src/main/__tests__/service_write_mode.spec.ts

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { FileWrittenWritten, Signal, type SignalPayloads } from "../../shared/signals.gen";

const filename = "note.txt";
const saved = "editor\n";
const appended = { kind: "appended", written: FileWrittenWritten.AT_REST, seq: 7 };

const childSave = `
const { readdir, stat, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { writeInWorkspace } = require(process.argv[1]);
const [folder, filename, body, otherBytes] = JSON.parse(process.argv[2]);
let pendingMode;
const append = async () => {
  const temporary = (await readdir(folder)).find((name) => name.startsWith(".substrate-write-"));
  if (temporary !== undefined) pendingMode = (await stat(join(folder, temporary))).mode & 0o777;
  if (otherBytes !== null) await writeFile(join(folder, filename), otherBytes);
  return ${JSON.stringify(appended)};
};
writeInWorkspace(folder, filename, body, "session", append, new AbortController().signal)
  .then((answer) => console.log(JSON.stringify({ answer, pendingMode })))
  .catch((error) => { console.error(error); process.exitCode = 1; });
`;

type ChildResult = {
  answer: {
    status?: number;
    body: string;
    report: { name: Signal; payload: SignalPayloads[Signal.FILE_WRITTEN] } | null;
  } | null;
  pendingMode?: number;
};

async function workspace(context: TestContext): Promise<string> {
  const folder = await realpath(await mkdtemp(join(tmpdir(), "service-write-mode-")));
  context.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

function save(folder: string, otherBytes: string | null = null, baseHash?: string): ChildResult {
  const body = JSON.stringify({ text: saved, base_sha256: baseHash });
  const output = execFileSync(
    "/bin/sh",
    [
      "-c",
      'umask 027 && exec "$@"',
      "service-write-mode",
      process.execPath,
      "--import",
      "tsx",
      "-e",
      childSave,
      resolve(__dirname, "../../service_host/write.ts"),
      JSON.stringify([folder, filename, body, otherBytes]),
    ],
    { encoding: "utf8", timeout: 10_000 },
  );
  return JSON.parse(output) as ChildResult;
}

for (const mode of [0o755, 0o644]) {
  void test(`saving an existing file preserves its ${mode.toString(8)} mode`, async (context) => {
    const folder = await workspace(context);
    const target = join(folder, filename);
    await writeFile(target, "before\n");
    await chmod(target, mode);

    const { answer, pendingMode } = save(folder);

    assert.equal(pendingMode, 0o600);
    assert.equal(answer?.report?.name, Signal.FILE_WRITTEN);
    assert.equal(await readFile(target, "utf8"), saved);
    assert.equal((await stat(target)).mode & 0o777, mode);
    assert.deepEqual(await readdir(folder), [filename]);
  });
}

void test("creating a file applies the child process's 0027 umask to 0666", async (context) => {
  const folder = await workspace(context);

  const { answer } = save(folder);

  const target = join(folder, filename);
  assert.equal(answer?.report?.payload.created, true);
  assert.equal(await readFile(target, "utf8"), saved);
  assert.equal((await stat(target)).mode & 0o777, 0o640);
  assert.deepEqual(await readdir(folder), [filename]);
});

void test("a private save stays private during append and refuses changed target bytes", async (context) => {
  const folder = await workspace(context);
  const target = join(folder, filename);
  const before = Buffer.from("before\n");
  const changed = Buffer.from("outside");
  await writeFile(target, before);
  await chmod(target, 0o600);
  const baseHash = createHash("sha256").update(before).digest("hex");

  const { answer, pendingMode } = save(folder, changed.toString(), baseHash);

  assert.equal(pendingMode, 0o600);
  assert.equal(answer?.status, 409);
  assert.equal(answer.report, null);
  const body = JSON.parse(answer.body) as { error: string };
  assert.match(body.error, /reached the record/);
  assert.deepEqual(await readFile(target), changed);
  assert.equal((await stat(target)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(folder), [filename]);
});

void test("creating a file refuses an empty target that appears during append", async (context) => {
  const folder = await workspace(context);
  const target = join(folder, filename);

  const { answer } = save(folder, "");

  assert.equal(answer?.status, 409);
  assert.equal(answer.report, null);
  assert.deepEqual(await readFile(target), Buffer.alloc(0));
  assert.deepEqual(await readdir(folder), [filename]);
});

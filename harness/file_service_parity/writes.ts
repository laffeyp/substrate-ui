// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The write group: which requests the window host routes as a save, the cases on a record and off
// one, what the three records hold after them, the refused sessions and the failures.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FileWrittenWritten, Signal } from "../../src/shared/signals.gen";
import { movedRequest } from "../../src/window_host/moved_routes";
import { scratchDir } from "../library/scratch_folders";
import { answerHashOf, daemonCall, rawOf, sameAnswer } from "./answers";
import { hash, row, timed, checks } from "./report";
import { session } from "./test_daemon";
import { served, writeCases } from "./write_cases";
import { runWriteCase } from "./write_checks";
import { caseWriteFailures } from "./write_failures";
import { newTrio, recordEdits, writeSide } from "./write_worlds";

async function caseWrites(daemonSocket: string): Promise<void> {
  const trio = await timed("write worlds built", () => newTrio(daemonSocket, "main"));
  for (const c of writeCases()) await runWriteCase(trio, c);
  const [fromDaemon, fromService, fromRouted] = [
    recordEdits(trio.daemon),
    recordEdits(trio.service),
    recordEdits(trio.routed),
  ];
  const entries = JSON.parse(fromDaemon) as unknown[];
  checks.check(
    `write, the records: the daemon's holds ${entries.length} FileWritten entries, the service host's and the window host's hold the same, seq and payload`,
    entries.length >= 40 && fromService === fromDaemon && fromRouted === fromDaemon,
    `${fromDaemon.length} / ${fromService.length} / ${fromRouted.length} bytes`,
  );
  row(
    "write",
    "the FileWritten entries each record holds",
    hash(fromDaemon),
    hash(fromService === fromRouted ? fromService : "different"),
  );
  trio.side.close();
}

async function caseWriteOffRecord(daemonSocket: string): Promise<void> {
  const trio = await newTrio(daemonSocket, "off", false);
  const cases = [
    served("off the record: a new file", "src/off.txt", { text: "off\n" }, true),
    served("off the record: an overwrite", "README.md", { text: "off too\n" }, false),
  ];
  for (const c of cases) await runWriteCase(trio, c);
  const answers = trio.side.reports
    .filter((r) => r.name === Signal.FILE_WRITTEN)
    .map((r) => (r.name === Signal.FILE_WRITTEN ? [r.payload.written, r.payload.seq] : null));
  checks.check(
    "write, off the record: every save is off_record with no seq, and no entry is on any record",
    answers.length === 4 &&
      answers.every((a) => a?.[0] === FileWrittenWritten.OFF_RECORD && a[1] === null) &&
      [trio.daemon, trio.service, trio.routed].every((world) => recordEdits(world) === "[]"),
    JSON.stringify(answers),
  );
  trio.side.close();
}

async function caseWriteRefusals(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-write-gone-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const side = writeSide(daemonSocket);
  for (const [what, id] of [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const) {
    const target = `/api/session/${id}/file?path=a.txt`;
    const direct = await daemonCall(target, "PUT", '{"text":"b"}');
    side.asked.length = 0;
    const via = rawOf(
      await side.routed.request({
        path: target,
        method: "PUT",
        body: '{"text":"b"}',
        deadlineMs: 30_000,
      }),
    );
    checks.check(
      `write, ${what}: the daemon's 404 and its text, through the window host, which asked the daemon for the PUT`,
      direct.status === 404 && sameAnswer(via, direct) && side.asked.includes(`PUT ${target}`),
      `${direct.status} ${direct.body.toString("utf8")}`,
    );
    row("write", `refusal: ${what}`, answerHashOf(direct), answerHashOf(via));
  }
  checks.check(
    "write, refused sessions: the record was asked nothing",
    side.edits.length === 0 && side.reports.length === 0,
  );
  side.close();
}

function checkWriteRouting(): void {
  const put = movedRequest("PUT", "/api/session/s_a1/file?path=a.txt", '{"text":"x"}');
  const read = movedRequest("GET", "/api/session/s_a1/file?path=a.txt");
  checks.check(
    "write routing: PUT /file is route write with its query and its body; GET /file is still the read",
    [
      put?.route === "write",
      put?.query === "path=a.txt",
      put?.body === '{"text":"x"}',
      read?.route === "file",
    ].every(Boolean),
  );
  checks.check(
    "write routing: a PUT with no body carries an empty one",
    movedRequest("PUT", "/api/session/s_a1/file?path=a")?.body === "",
  );
  const daemons = [
    movedRequest("PUT", "/api/session/s_a1/file?path=a", new Uint8Array(2)),
    movedRequest("POST", "/api/session/s_a1/file", "{}"),
    movedRequest("PUT", "/api/session/s_a1/files", "{}"),
    movedRequest("PUT", "/api/session/s%5Fa1/file", "{}"),
    movedRequest("DELETE", "/api/session/s_a1/file"),
  ];
  checks.check(
    "write routing: a PUT of bytes, a POST to /file, a PUT to /files, a PUT with a percent escape in its path and a DELETE are the daemon's",
    daemons.every((moved) => moved === null),
  );
}

export async function caseWriteGroup(daemonSocket: string): Promise<void> {
  checkWriteRouting();
  await timed("write cases", () => caseWrites(daemonSocket));
  await timed("write off the record", () => caseWriteOffRecord(daemonSocket));
  await timed("write refusals", () => caseWriteRefusals(daemonSocket));
  await timed("write failures", () => caseWriteFailures());
}

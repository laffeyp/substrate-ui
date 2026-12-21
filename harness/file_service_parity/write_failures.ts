// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A save that goes wrong in the service host: a busy record, one that does not answer, a cancel
// before and after the record is asked, and a rename that fails. The file is whole or as it was.

import * as fs from "node:fs";
import { unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { FileService, type TraceReport } from "../../src/service_host/files";
import {
  writeInWorkspace,
  type RecordAppend,
  type RecordAppender,
} from "../../src/service_host/write";
import { FileWrittenWritten, Signal } from "../../src/shared/signals.gen";
import { scratchDir } from "../library/scratch_folders";
import { checks } from "./report";
import { rawLink } from "./service_links";

interface Scratch {
  ws: string;
  file: string;
  folder: string;
}
function scratchWorkspace(tag: string): Scratch {
  const ws = fs.realpathSync(scratchDir(`fsp-write-${tag}-`));
  writeFileSync(join(ws, "a.txt"), "old\n");
  return { ws, file: join(ws, "a.txt"), folder: ws };
}
const saveOf = (text: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ text, ...extra });
const temporaries = (ws: string): string[] =>
  fs.readdirSync(ws).filter((name) => name.startsWith(".substrate-write-"));
const appended =
  (
    written: FileWrittenWritten = FileWrittenWritten.AT_REST,
    seq: number | null = 7,
  ): RecordAppender =>
  () =>
    Promise.resolve<RecordAppend>({ kind: "appended", written, seq });
const noSignal = (): AbortSignal => new AbortController().signal;

async function caseWriteBusy(): Promise<void> {
  const place = scratchWorkspace("record-busy");
  const refusal: RecordAppend = {
    kind: "answered",
    status: 503,
    statusText: "Service Unavailable",
    body: '{"error":"the record was busy, so the file is unchanged: x"}',
  };
  const busy = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    () => Promise.resolve(refusal),
    noSignal(),
  );
  checks.check(
    "write failure, the record is busy: the daemon's 503 and its text are the answer as given, no tag, the file untouched and no temporary file left",
    busy?.status === 503 &&
      busy.statusText === "Service Unavailable" &&
      busy.body === '{"error":"the record was busy, so the file is unchanged: x"}' &&
      busy.report === null &&
      fs.readFileSync(place.file, "utf8") === "old\n" &&
      temporaries(place.ws).length === 0,
  );
}

async function caseWriteSilent(): Promise<void> {
  const place = scratchWorkspace("record-silent");
  const silent = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    () => Promise.resolve<RecordAppend>({ kind: "unknown" }),
    noSignal(),
  );
  const thrown = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    () => Promise.reject(new Error("the socket broke")),
    noSignal(),
  );
  checks.check(
    "write failure, the record does not answer (or the ask throws): the host answers nothing, the daemon is to be asked, the file is untouched and no temporary file is left",
    silent === null &&
      thrown === null &&
      fs.readFileSync(place.file, "utf8") === "old\n" &&
      temporaries(place.ws).length === 0,
  );
}

async function caseWriteCancelBefore(): Promise<void> {
  const place = scratchWorkspace("cancel-before");
  const stopped = new AbortController();
  stopped.abort();
  const asks: string[] = [];
  const answer = await writeInWorkspace(
    place.ws,
    "a.txt",
    saveOf("new\n"),
    "s_x",
    (session) => {
      asks.push(session);
      return appended()(session, { path: "a.txt", old_text: null, new_text: "", view: "editor" });
    },
    stopped.signal,
  );
  checks.check(
    "write failure, a cancel before the record is asked: nothing is answered, the record is not asked, the file is untouched and the temporary file is removed",
    answer === null &&
      asks.length === 0 &&
      fs.readFileSync(place.file, "utf8") === "old\n" &&
      temporaries(place.ws).length === 0,
  );
}

export async function caseWriteFailures(): Promise<void> {
  await caseWriteBusy();
  await caseWriteSilent();
  await caseWriteCancelBefore();
  await caseWriteRenameFails();
  await caseWriteCancelAfter();
}

async function caseWriteRenameFails(): Promise<void> {
  const d = scratchWorkspace("rename");
  const gone: RecordAppender = () => {
    for (const name of temporaries(d.ws)) unlinkSync(join(d.ws, name));
    return Promise.resolve<RecordAppend>({
      kind: "appended",
      written: FileWrittenWritten.AT_REST,
      seq: 3,
    });
  };
  const failed = await writeInWorkspace(d.ws, "a.txt", saveOf("new\n"), "s_x", gone, noSignal());
  const body = JSON.parse(failed?.body ?? "{}") as { error?: string };
  checks.check(
    "write failure, the rename fails after the edit is on the record: a 500 naming the code, no tag, the file as it was, no temporary file left",
    failed?.status === 500 &&
      failed.report === null &&
      body.error?.endsWith("ENOENT") === true &&
      fs.readFileSync(d.file, "utf8") === "old\n" &&
      temporaries(d.ws).length === 0,
    JSON.stringify(failed),
  );
}

async function caseWriteCancelAfter(): Promise<void> {
  const e = scratchWorkspace("cancel-after");
  const reports: TraceReport[] = [];
  const slow: RecordAppender = async () => {
    await sleep(300);
    return { kind: "appended", written: FileWrittenWritten.AT_REST, seq: 9 } satisfies RecordAppend;
  };
  const service = new FileService({ report: (r) => reports.push(r), appender: slow });
  const link = rawLink(service, 1);
  const heard: string[] = [];
  const id = "cancel-write";
  link.port.on("message", (m: { id?: string; ev?: string }) => {
    if (m.id === id) heard.push(String(m.ev));
  });
  link.port.postMessage({
    op: "read",
    id,
    route: "write",
    session: "s_x",
    root: e.ws,
    query: "path=a.txt",
    body: saveOf("written\n"),
  });
  await sleep(100);
  link.port.postMessage({ op: "cancel", id });
  await sleep(700);
  const tags = reports.filter((r) => r.name === Signal.FILE_WRITTEN);
  checks.check(
    "write failure, a cancel after the record is asked: the file is written whole, the tag is reported once, nothing is answered, no temporary file is left",
    fs.readFileSync(e.file, "utf8") === "written\n" &&
      tags.length === 1 &&
      heard.length === 0 &&
      temporaries(e.ws).length === 0,
    `${JSON.stringify(heard)} ${tags.length} tag(s)`,
  );
  link.close();
}

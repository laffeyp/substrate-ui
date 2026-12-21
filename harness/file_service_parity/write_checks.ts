// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One save sent to all three answerers, and the answers, the tags, the edits asked of the record
// and the three trees compared. The daemon writes a file with mode 0600; the service host keeps the
// mode a file has, and gives a new one 0666 under the umask.

import { isDeepStrictEqual } from "node:util";
import { WRITE_TEMP_PREFIX } from "../../src/service_host/daemon_forms";
import type { TraceReport } from "../../src/service_host/files";
import type { RecordEdit } from "../../src/service_host/write";
import { Signal } from "../../src/shared/signals.gen";
import { answerHashOf, daemonCall, rawOf, sameAnswer, type Raw } from "./answers";
import { noteTime, row, checks } from "./report";
import { rawRead } from "./service_links";
import { bodyFor, type WriteCase } from "./write_cases";
import { treeOf, type Asked, type WriteTrio, type WriteWorld } from "./write_worlds";
import { bodyText } from "../library/json_text";

const saveTarget = (session: string, rel: string, query?: string): string =>
  `/api/session/${session}/file?${query ?? `path=${encodeURIComponent(rel)}`}`;

export async function runWriteCase(trio: WriteTrio, c: WriteCase): Promise<void> {
  const began = performance.now();
  try {
    await runWriteCaseTimed(trio, c);
  } finally {
    noteTime(`case ${c.name}`, began);
  }
}

async function runWriteCaseTimed(trio: WriteTrio, c: WriteCase): Promise<void> {
  const { daemon, service, routed, side } = trio;
  const label = `write, ${c.name}`;
  const text = bodyText(bodyFor(c, daemon.fixture.ws));
  const before = treeOf(service.fixture);
  const expectedDaemon = treeOf(daemon.fixture);
  const direct = await daemonCall(saveTarget(daemon.session, c.rel, c.query), "PUT", text);
  const reportsBefore = side.reports.length;
  const editsBefore = side.edits.length;
  const raw = await rawRead(
    side.link,
    "write",
    service.session,
    service.fixture.ws,
    c.query ?? `path=${encodeURIComponent(c.rel)}`,
    text,
  );
  const afterRaw = treeOf(service.fixture);
  side.asked.length = 0;
  const via = rawOf(
    await side.routed.request({
      path: saveTarget(routed.session, c.rel, c.query),
      method: "PUT",
      body: text,
      deadlineMs: 120_000,
    }),
  );
  const writesAtDaemon = side.asked.filter((asked) => asked.startsWith("PUT "));
  if (c.kind === "serves")
    checkWriteServed({
      label,
      c,
      direct,
      raw,
      via,
      writesAtDaemon,
      reports: side.reports.slice(reportsBefore),
      edits: side.edits.slice(editsBefore),
      trio,
      sent: text,
    });
  else
    await checkWriteDaemons({
      label,
      c,
      direct,
      raw,
      via,
      writesAtDaemon,
      trio,
      before,
      afterRaw,
      reports: side.reports.length - reportsBefore,
      edits: side.edits.length - editsBefore,
      text,
    });
  let permissionDetail = "";
  if (direct.status === 200) {
    const { path, sha256 } = JSON.parse(String(direct.body)) as { path: string; sha256: string };
    const digest = sha256.slice(0, 12);
    const newMode = (0o666 & ~process.umask()).toString(8);
    const mode = c.kind === "delegates" ? "600" : c.created ? newMode : before[path]?.split(" ")[0];
    expectedDaemon[path] = `600 ${digest}`;
    before[path] = `${mode} ${digest}`;
    permissionDetail = `${path}, daemon 0600, host paths 0${mode}`;
  }
  const observed = [daemon, service, routed].map((world) => treeOf(world.fixture));
  checks.check(
    `${label}: expected files, modes and bytes in all three worlds and no temporary files`,
    isDeepStrictEqual(observed, [expectedDaemon, before, before]) &&
      !Object.keys(observed[0]).some((name) => name.includes(WRITE_TEMP_PREFIX)),
    permissionDetail,
  );
  row(
    "write",
    c.name,
    answerHashOf(direct),
    answerHashOf(c.kind === "serves" ? (raw ?? via) : via),
  );
}

interface WriteOutcome {
  label: string;
  c: WriteCase;
  direct: Raw;
  raw: Raw | null;
  via: Raw;
  writesAtDaemon: string[];
  trio: WriteTrio;
  reports: TraceReport[];
  edits: Asked[];
  sent: string;
}

function checkWriteServed(got: WriteOutcome): void {
  const { label, c, direct, raw, via, trio } = got;
  checks.check(
    `${label}: the daemon answers 200`,
    direct.status === 200,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 160)}`,
  );
  checks.check(
    `${label}: the service host's answer equals the daemon's: status, reason phrase, content type, cache control, length, every byte, the record's seq included`,
    raw !== null && sameAnswer(raw, direct),
    raw === null
      ? "refused"
      : `${raw.status} ${raw.body.toString("utf8").slice(0, 160)} against ${direct.body.toString("utf8").slice(0, 160)}`,
  );
  checks.check(
    `${label}: the window host's answer equals the daemon's and the daemon was asked for no PUT`,
    sameAnswer(via, direct) && got.writesAtDaemon.length === 0,
    JSON.stringify(got.writesAtDaemon),
  );
  const answer = JSON.parse(direct.body.toString("utf8")) as {
    size: number;
    written: string;
    seq: number | null;
  };
  const want = {
    bytes: answer.size,
    created: c.created,
    written: answer.written,
    seq: answer.seq,
    encoding: c.encoding,
  };
  const tagged =
    got.reports.length === 2 &&
    got.reports.every(
      (r) =>
        r.name === Signal.FILE_WRITTEN &&
        JSON.stringify({ ...r.payload, session_id: undefined }) ===
          JSON.stringify({ ...want, session_id: undefined }),
    );
  checks.check(
    `${label}: the tag reported is the daemon's (FILE_WRITTEN ${JSON.stringify(want)}), once for each of the two saves`,
    tagged,
    JSON.stringify(got.reports.map((r) => r.payload)),
  );
  const text = (JSON.parse(got.sent) as { text: string }).text;
  const asks = (world: WriteWorld): RecordEdit[] =>
    got.edits.filter((edit) => edit.session === world.session).map((edit) => edit.edit);
  const right = (world: WriteWorld): boolean =>
    asks(world).length === 1 &&
    asks(world)[0].new_text === text &&
    asks(world)[0].view === viewOf(c);
  checks.check(
    `${label}: each save asked the record once, with the file's new text and the view`,
    right(trio.service) && right(trio.routed),
    JSON.stringify(
      [trio.service, trio.routed].map((world) => asks(world).map((edit) => edit.view)),
    ),
  );
}

function viewOf(c: WriteCase): string {
  const body =
    typeof c.body === "object" && !Array.isArray(c.body) ? (c.body as { view?: unknown }) : {};
  return typeof body.view === "string" && body.view !== "" ? body.view : "editor";
}

interface WriteRefused {
  label: string;
  c: WriteCase;
  direct: Raw;
  raw: Raw | null;
  via: Raw;
  writesAtDaemon: string[];
  trio: WriteTrio;
  before: Record<string, string>;
  afterRaw: Record<string, string>;
  reports: number;
  edits: number;
  text: string;
}

async function checkWriteDaemons(got: WriteRefused): Promise<void> {
  const { label, c, direct, raw, via } = got;
  const said =
    c.kind === "refuses" ? [400, 404, 409].includes(direct.status) : direct.status === 200;
  checks.check(
    `${label}: the daemon ${c.kind === "refuses" ? "refuses it with 400, 404 or 409" : "answers it with 200"}`,
    said,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 160)}`,
  );
  checks.check(
    `${label}: the service host does not answer it and writes nothing, asks nothing of the record and reports no tag; the window host's answer is the daemon's, text and status included, and the daemon was asked once for the PUT`,
    raw === null &&
      JSON.stringify(got.afterRaw) === JSON.stringify(got.before) &&
      got.reports === 0 &&
      got.edits === 0 &&
      sameAnswer(via, direct) &&
      got.writesAtDaemon.length === 1,
    `raw ${raw === null ? "refused" : "answered"}; ${got.reports} tag(s); ${got.edits} ask(s); PUTs at the daemon ${JSON.stringify(got.writesAtDaemon)}`,
  );
  if (c.kind === "delegates")
    await daemonCall(saveTarget(got.trio.service.session, c.rel, c.query), "PUT", got.text);
}

// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One case asked of all three answerers and compared as bytes. Where the service host answers, the
// daemon is asked for no read and the tag reported is the one its answer implies. Where it does
// not, the window host's answer is the daemon's, asked once, and no tag is reported. A listing of
// one folder is checked against the daemon's whole list filtered to it, because the daemon takes no
// `dir`.

import type { TraceReport } from "../../src/service_host/files";
import { answerHashOf, daemonCall, rawOf, sameAnswer, targetOf, type Raw } from "./answers";
import { expectedReport } from "./expected_reports";
import { CASE_SESSION, type ReadCase } from "./read_cases";
import { ROUTE_PATH, routeOf, type ReadWorld } from "./read_world";
import { noteTime, row, checks } from "./report";
import { rawRead } from "./service_links";

interface ReadOutcome {
  label: string;
  route: string;
  query: string;
  request?: string;
  direct: Raw;
  raw: Raw | null;
  routed: Raw;
  readsAtDaemon: string[];
  reports: TraceReport[];
}

function checkServed(world: ReadWorld, outcome: ReadOutcome): void {
  const { label, direct, raw, routed } = outcome;
  checks.check(
    `${label}: the daemon answers 200`,
    direct.status === 200,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 120)}`,
  );
  checks.check(
    `${label}: the service host's answer equals the daemon's: status, reason phrase, content type, cache control, length, every byte`,
    raw !== null && sameAnswer(raw, direct),
    raw === null ? "refused" : `${raw.status} ${raw.length} against ${direct.length}`,
  );
  checks.check(
    `${label}: the window host's answer equals the daemon's and the daemon was asked for no read`,
    sameAnswer(routed, direct) && outcome.readsAtDaemon.length === 0,
    JSON.stringify(outcome.readsAtDaemon),
  );
  const want = expectedReport(
    outcome.route,
    world.session,
    direct,
    new URLSearchParams(outcome.query),
    outcome.request,
  );
  checks.check(
    `${label}: the tag reported is the daemon's (${want?.name ?? "none"}), once for each of the two reads`,
    want !== null &&
      outcome.reports.length === 2 &&
      outcome.reports.every(
        (r) => r.name === want.name && JSON.stringify(r.payload) === JSON.stringify(want.payload),
      ),
    JSON.stringify(outcome.reports.map((r) => [r.name, r.payload])),
  );
}

interface ListedFiles {
  files: string[];
  truncated: boolean;
  unreadable: number;
}

const listsOnly = (got: ListedFiles | null, want: string[]): boolean =>
  got !== null && !got.truncated && JSON.stringify(got.files) === JSON.stringify(want);

function underAnswer(outcome: ReadOutcome): { got: ListedFiles | null; want: string[] } {
  const dir = new URLSearchParams(outcome.query).get("dir") ?? "";
  const prefix = dir === "." ? "" : `${dir}/`;
  const whole = JSON.parse(outcome.direct.body.toString("utf8")) as ListedFiles;
  const { raw } = outcome;
  return {
    want: whole.files.filter((path) => path.startsWith(prefix)),
    got: raw === null ? null : (JSON.parse(raw.body.toString("utf8")) as ListedFiles),
  };
}

function checkUnder(world: ReadWorld, outcome: ReadOutcome): void {
  const { label, direct, raw, routed } = outcome;
  const { got, want } = underAnswer(outcome);
  checks.check(
    `${label}: the daemon answers 200 with every file`,
    direct.status === 200,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 120)}`,
  );
  checks.check(
    `${label}: the service host lists the files under the folder, the daemon's whole list filtered to it, with no stop`,
    raw?.status === 200 && listsOnly(got, want),
    got === null ? "refused" : `${got.files.length} against ${want.length}`,
  );
  checks.check(
    `${label}: the window host's answer is the service host's and the daemon was asked for no read`,
    raw !== null && sameAnswer(routed, raw) && outcome.readsAtDaemon.length === 0,
    JSON.stringify(outcome.readsAtDaemon),
  );
  const payload = JSON.stringify({
    session_id: world.session,
    files: want.length,
    truncated: false,
    unreadable: got === null ? 0 : got.unreadable,
  });
  checks.check(
    `${label}: FILES_LISTED_ALL is reported once for each of the two reads, with the files it listed`,
    outcome.reports.length === 2 &&
      outcome.reports.every(
        (report) =>
          String(report.name) === "FILES_LISTED_ALL" && JSON.stringify(report.payload) === payload,
      ),
    JSON.stringify(outcome.reports.map((report) => [report.name, report.payload])),
  );
}

function checkDaemons(kind: ReadCase["kind"], outcome: ReadOutcome): void {
  const { label, direct, raw, routed } = outcome;
  const said =
    kind === "refuses"
      ? direct.status === 400 || direct.status === 404
      : kind === "faults"
        ? direct.status === 500
        : direct.status === 200;
  checks.check(
    `${label}: the daemon ${kind === "refuses" ? "refuses it with 400 or 404" : kind === "faults" ? "faults on it with 500" : "answers it with 200"}`,
    said,
    `${direct.status} ${direct.body.toString("utf8").slice(0, 120)}`,
  );
  checks.check(
    `${label}: the service host does not answer it, and the window host's answer is the daemon's, text and status included; the daemon was asked once and no tag was reported`,
    raw === null &&
      sameAnswer(routed, direct) &&
      outcome.readsAtDaemon.length === 1 &&
      outcome.reports.length === 0,
    `raw ${raw === null ? "refused" : "answered"}; asked ${JSON.stringify(outcome.readsAtDaemon)}; ${outcome.reports.length} tag(s)`,
  );
}

export async function runReadCase(world: ReadWorld, c: ReadCase): Promise<void> {
  const began = performance.now();
  try {
    await runReadCaseTimed(world, c);
  } finally {
    noteTime(`case ${c.name}`, began);
  }
}

async function runReadCaseTimed(world: ReadWorld, c: ReadCase): Promise<void> {
  const target = c.target.replace(CASE_SESSION, world.session);
  const { query } = targetOf(target);
  const route = routeOf(target);
  const direct = await daemonCall(target, c.method ?? "GET", c.body);
  const reportsBefore = world.service.reports.length;
  const raw = await rawRead(
    world.link,
    route,
    world.session,
    world.fixture.ws,
    c.method === "POST" ? "" : query,
    c.body,
  );
  world.asked.length = 0;
  const routed = rawOf(
    await world.routed.request({
      path: targetOf(target).path,
      method: c.method ?? "GET",
      body: c.body,
      deadlineMs: 30_000,
    }),
  );
  const outcome: ReadOutcome = {
    label: `read, ${c.name}`,
    route,
    query,
    request: c.body,
    direct,
    raw,
    routed,
    readsAtDaemon: world.asked.filter((asked) => ROUTE_PATH.test(asked)),
    reports: world.service.reports.slice(reportsBefore),
  };
  if (c.kind === "under") {
    checkUnder(world, outcome);
    return;
  }
  if (c.kind === "serves") checkServed(world, outcome);
  else checkDaemons(c.kind, outcome);
  row(
    route,
    c.name,
    answerHashOf(direct),
    answerHashOf(c.kind === "serves" ? (raw ?? routed) : routed),
  );
}

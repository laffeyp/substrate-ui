// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The read group: its cases and refusals; the line indexes (one scan for a version, shared by reads
// at once, eight kept, a changed file scanned again); and a read with no link to the service host,
// one its caller cancels, and one whose link closes under it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MessageChannel } from "node:worker_threads";
import { Cancelled } from "../../src/window_host/operation";
import { DaemonRequests } from "../../src/window_host/requests";
import { routedDaemon } from "../../src/window_host/routed_daemon";
import { ServiceLink } from "../../src/window_host/service_link";
import { scratchDir } from "../library/scratch_folders";
import { answerHashOf, daemonGet, rawOf, sameAnswer, type Raw } from "./answers";
import { READ_EXTRAS, readCases, readLinks } from "./read_cases";
import { runReadCase } from "./read_checks";
import { caseReadRefusals } from "./read_refusals";
import { openWorld } from "./read_world";
import { row, timed, checks } from "./report";
import { newService, rawLink, rawRead } from "./service_links";
import { session } from "./test_daemon";
import { put, repoWorkspace, rows } from "./workspaces";
import { hostEnd } from "../library/host_ports";

const READ_REFUSALS: ReadonlyArray<readonly [string, string]> = [
  ["file", "file?path=a.txt"],
  ["lines", "lines?path=a.txt"],
  ["bytes", "bytes?path=a.txt"],
];
async function caseLineIndexes(): Promise<void> {
  const base = scratchDir("fsp-index-");
  const ws = join(base, "ws");
  mkdirSync(ws);
  for (let n = 0; n < 10; n++) writeFileSync(join(ws, `f${n}.txt`), rows(3000 + n));
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const read = (name: string, from = 0): Promise<Raw | null> =>
    rawRead(link, "lines", "s_x", ws, `path=${name}&from=${from}&count=2`);
  const scans = (): number => svc.service.lineIndexes.scans;
  await read("f0.txt");
  await read("f0.txt", 1500);
  await read("f0.txt", 2999);
  checks.check(
    "line index: three reads of one version scan the file once",
    scans() === 1,
    `${scans()} scan(s)`,
  );
  await Promise.all([read("f1.txt"), read("f1.txt", 1200), read("f1.txt", 2000)]);
  checks.check(
    "line index: three reads of one version at once share one scan",
    scans() === 2,
    `${scans()} scan(s)`,
  );
  writeFileSync(join(ws, "f0.txt"), rows(3000) + "more\n");
  const changed = await read("f0.txt", 2999);
  checks.check(
    "line index: a changed file is scanned again, and the new line is read",
    scans() === 3 &&
      changed !== null &&
      (JSON.parse(changed.body.toString("utf8")) as { total: number }).total === 3002,
    `${scans()} scan(s)`,
  );
  for (let n = 2; n < 10; n++) await read(`f${n}.txt`);
  const before = scans();
  await read("f9.txt");
  checks.check(
    "line index: the last eight versions are kept: the newest is read with no scan",
    scans() === before,
    `${scans()} scan(s) after ${before}`,
  );
  await read("f1.txt");
  checks.check(
    "line index: a version past the eighth is scanned again",
    scans() === before + 1,
    `${scans()} scan(s) after ${before}`,
  );
  link.close();
}

async function caseReadLinks(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-read-links-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const asked: string[] = [];
  const counting = {
    request: (spec: Parameters<DaemonRequests["request"]>[0]) => {
      asked.push(spec.path);
      return real.request(spec);
    },
    openStream: real.openStream.bind(real),
  };
  const target = `/api/session/${sid}/file?path=README.md`;
  const direct = await daemonGet(target);

  const unlinked = new ServiceLink();
  const waited = await routedDaemon(counting, unlinked).request({
    path: target,
    method: "GET",
    deadlineMs: 400,
  });
  checks.check(
    "read links: with no link to the service host the read waits for one under its deadline and asks the daemon for no read",
    waited.kind === "timeout" && !asked.some((path) => path.endsWith("/file?path=README.md")),
    JSON.stringify(asked),
  );

  const controller = new AbortController();
  const stopped = routedDaemon(counting, unlinked).request({
    path: target,
    method: "GET",
    deadlineMs: 5_000,
    signal: controller.signal,
  });
  controller.abort(new Cancelled("the pane closed"));
  const stoppedResult = await stopped;
  checks.check(
    "read links: a read its caller cancels ends as cancelled with the caller's reason",
    stoppedResult.kind === "cancelled" && stoppedResult.why === "the pane closed",
    JSON.stringify(stoppedResult),
  );

  asked.length = 0;
  const deaf = new MessageChannel();
  const hostLink = new ServiceLink();
  hostLink.attach(hostEnd(deaf.port1));
  deaf.port2.on("message", () => {
    deaf.port2.close();
  });
  const fellBack = rawOf(
    await routedDaemon(counting, hostLink).request({
      path: target,
      method: "GET",
      deadlineMs: 10_000,
    }),
  );
  checks.check(
    "read links: a link that closes under a read sends the read to the daemon, and its answer is the daemon's",
    sameAnswer(fellBack, direct) &&
      asked.filter((path) => path.endsWith("/file?path=README.md")).length === 1,
    JSON.stringify(asked),
  );
  row("file", "a link that closes under a read", answerHashOf(direct), answerHashOf(fellBack));
  real.destroy();
}

export async function caseReads(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-reads-");
  const fixture = repoWorkspace(join(base, "one"));
  put(fixture.ws, READ_EXTRAS);
  readLinks(fixture.ws, fixture.outside);
  const { world, real, hostLink, close } = await openWorld(daemonSocket, fixture);
  for (const c of readCases()) await runReadCase(world, c);
  await timed("read refusals", () => caseReadRefusals(world, real, hostLink, READ_REFUSALS));
  close();
  await timed("read line indexes", () => caseLineIndexes());
  await timed("read links", () => caseReadLinks(daemonSocket));
}

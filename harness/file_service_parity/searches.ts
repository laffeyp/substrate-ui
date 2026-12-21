// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The search group: both workspaces with their cases, the refusals of a POST, the large bodies, a
// cancelled search, and the generated patterns.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { MessageChannel } from "node:worker_threads";
import { DaemonRequests } from "../../src/window_host/requests";
import { routedDaemon } from "../../src/window_host/routed_daemon";
import { ServiceLink } from "../../src/window_host/service_link";
import { scratchDir, unlockFolder } from "../library/scratch_folders";
import { answerHashOf, daemonCall, rawOf, sameAnswer } from "./answers";
import type { ReadCase } from "./read_cases";
import { runReadCase } from "./read_checks";
import { caseReadRefusals } from "./read_refusals";
import { openWorld } from "./read_world";
import { replaceCases } from "./replace_cases";
import { row, timed, checks } from "./report";
import { oddSearchCases, searchGetCases, searchPostCases, searchRegexCases } from "./search_cases";
import { caseSearchLarge } from "./search_large_bodies";
import { caseSearchPatterns } from "./search_patterns";
import { oddSearchWorkspace, searchWorkspace } from "./search_workspaces";
import { newService, rawLink, rawRead } from "./service_links";
import { session } from "./test_daemon";
import type { Fixture } from "./workspaces";
import { hostEnd } from "../library/host_ports";

async function searchWorld(
  daemonSocket: string,
  fixture: Fixture,
  cases: ReadCase[],
  refusals = false,
): Promise<void> {
  const opened = await openWorld(daemonSocket, fixture);
  for (const c of cases) await runReadCase(opened.world, c);
  if (refusals)
    await caseReadRefusals(opened.world, opened.real, opened.hostLink, [["search", "search?q=a"]]);
  opened.close();
}

async function caseSearchRefusals(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-search-gone-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  const svc = newService();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  for (const [what, id] of [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const) {
    for (const [route, rest, body] of [
      ["search", "search", '{"q":"a"}'],
      ["replace", "search/replace", '{"q":"a","replace":"b"}'],
    ] as const) {
      const target = `/api/session/${id}/${rest}`;
      const direct = await daemonCall(target, "POST", body);
      const routed = rawOf(
        await routedDaemon(real, hostLink).request({
          path: target,
          method: "POST",
          body,
          deadlineMs: 30_000,
        }),
      );
      checks.check(
        `${route} POST of ${what}: the daemon's 404 and its text, through the window host`,
        direct.status === 404 && sameAnswer(routed, direct),
        `${direct.status} ${direct.body.toString("utf8")}`,
      );
      row(route, `refusal: ${what}`, answerHashOf(direct), answerHashOf(routed));
    }
  }
  channel.port1.close();
  real.destroy();
}

async function caseSearchCancel(): Promise<void> {
  const base = scratchDir("fsp-search-cancel-");
  const ws = join(base, "ws");
  for (let folder = 0; folder < 40; folder++) {
    mkdirSync(join(ws, `d${folder}`), { recursive: true });
    for (let n = 0; n < 1000; n++) writeFileSync(join(ws, `d${folder}`, `f${n}.txt`), "hay\n");
  }
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const heard: string[] = [];
  const id = "cancel-search";
  link.port.on("message", (m: { id?: string; ev?: string }) => {
    if (m.id === id) heard.push(String(m.ev));
  });
  const began = Date.now();
  const whole = await rawRead(link, "search", "s_x", ws, "q=needle");
  const took = Date.now() - began;
  checks.check(
    "search, a whole read of 40,000 files answers (the control: it takes long enough for a cancel to land first)",
    whole !== null && whole.status === 200 && took > 200,
    `${took} ms`,
  );
  svc.reports.length = 0;
  link.port.postMessage({
    op: "read",
    id,
    route: "search",
    session: "s_x",
    root: ws,
    query: "q=needle",
  });
  await sleep(40);
  link.port.postMessage({ op: "cancel", id });
  await sleep(took + 600);
  checks.check(
    "search, a cancelled read answers nothing and reports no tag",
    heard.length === 0 && svc.reports.length === 0,
    `heard ${JSON.stringify(heard)}; ${svc.reports.length} report(s)`,
  );
  link.close();
}

export async function caseSearches(daemonSocket: string): Promise<void> {
  const main = searchWorkspace(join(scratchDir("fsp-search-"), "one"));
  try {
    await searchWorld(
      daemonSocket,
      main,
      [...searchGetCases(), ...searchRegexCases(), ...searchPostCases(), ...replaceCases()],
      true,
    );
  } finally {
    unlockFolder(main);
  }
  await searchWorld(
    daemonSocket,
    oddSearchWorkspace(join(scratchDir("fsp-search-odd-"), "one")),
    oddSearchCases(),
  );
  await timed("search refusals", () => caseSearchRefusals(daemonSocket));
  await timed("search large bodies", () => caseSearchLarge(daemonSocket));
  await timed("search cancel", () => caseSearchCancel());
  await timed("search patterns", () => {
    caseSearchPatterns();
  });
}

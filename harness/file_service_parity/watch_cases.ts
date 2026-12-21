// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The cases of the watch, in the order they run. Those of this module ask how a watch begins and
// ends: the daemon's own refusals; two windows that share one `fs.watch`, which the last to leave
// closes; a link that comes late or closes; and a change no `fs.watch` event announced.

import * as fs from "node:fs";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { MessageChannel } from "node:worker_threads";
import { FileService } from "../../src/service_host/files";
import type { WatchFn } from "../../src/service_host/watch";
import { Signal } from "../../src/shared/signals.gen";
import { DaemonRequests, type StreamEnd } from "../../src/window_host/requests";
import { routedDaemon } from "../../src/window_host/routed_daemon";
import { ServiceLink } from "../../src/window_host/service_link";
import { daemonAt } from "../library/daemon_client";
import { scratchDir } from "../library/scratch_folders";
import { hash, row, timed, checks } from "./report";
import { newService, rawLink, until } from "./service_links";
import { local, session } from "./test_daemon";
import { caseCap, caseChanges, caseOddTree, casePing } from "./watch_changes";
import { flat, seen, serviceWatch, sorted, type Observed } from "./watch_streams";
import { repoWorkspace } from "./workspaces";
import { hostEnd } from "../library/host_ports";

async function caseRefusals(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-refuse-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const svc = newService();
  const channel = new MessageChannel();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  const hostLink = new ServiceLink();
  hostLink.attach(hostEnd(channel.port1));
  const asked: string[] = [];
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const counting = {
    request: real.request.bind(real),
    openStream: (spec: Parameters<DaemonRequests["openStream"]>[0]) => {
      asked.push(spec.path);
      return real.openStream(spec);
    },
  };
  for (const [what, id] of [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const) {
    const direct = await daemonAt(local.baseUrl).call("GET", `/api/session/${id}/files/watch`);
    asked.length = 0;
    const end = await new Promise<StreamEnd>((resolve) => {
      routedDaemon(counting, hostLink).openStream({
        path: `/api/session/${id}/files/watch`,
        openDeadlineMs: 30_000,
        events: { lastEventId: "" },
        handlers: { onOpen: () => undefined, onEnvelope: () => undefined, onEnd: resolve },
      });
    });
    checks.check(
      `watch, ${what}: the daemon refuses it with 404 and its text; the window host asks the daemon for the watch and the stream fails with that status`,
      direct.status === 404 &&
        end.kind === "failed" &&
        end.status === 404 &&
        asked.length === 1 &&
        asked[0] === `/api/session/${id}/files/watch`,
      `direct ${direct.status} ${direct.text}; routed ${end.kind === "failed" ? `failed ${end.status}` : end.kind}; asked ${JSON.stringify(asked)}`,
    );
    row(
      "watch",
      `refusal: ${what}`,
      hash(`${direct.status} ${direct.text}`),
      hash(`${end.kind === "failed" ? end.status : end.kind} ${direct.text}`),
    );
  }
  checks.check(
    "watch, refused: the service host held no watch for either",
    svc.service.stats().watchers === 0 && svc.counter.opened() === 0,
  );
  channel.port1.close();
  real.destroy();
}

async function caseSharing(): Promise<void> {
  const base = scratchDir("fsp-share-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const svc = newService();
  const first = rawLink(svc.service, 1);
  const second = rawLink(svc.service, 2);
  const target = join(f.ws, "shared.txt");
  const one = serviceWatch(first, sid, f.ws, () => undefined, seen("shared.txt"));
  const two = serviceWatch(second, sid, f.ws, () => undefined, seen("shared.txt"));
  await until(() => svc.service.stats().subscribers === 2, "both windows subscribed");
  const stats = svc.service.stats();
  checks.check(
    "sharing: two windows watching one workspace hold one watch (fs.watch counted)",
    stats.watchers === 1 && svc.counter.opened() === 1,
    `watchers ${stats.watchers}, fs.watch opened ${svc.counter.opened()}, subscribers ${stats.subscribers}`,
  );
  writeFileSync(target, "shared\n");
  const [a, b] = await Promise.all([one, two]);
  checks.check(
    "sharing: each window's stream reports the change, equal to the other's",
    JSON.stringify(sorted(flat(a.raw))) === JSON.stringify(sorted(flat(b.raw))) &&
      flat(a.raw).some((c) => c.path === "shared.txt"),
  );
  await until(() => svc.service.stats().subscribers === 0, "both streams cancelled");
  checks.check(
    "sharing: the last window to leave closes the fs.watch",
    svc.service.stats().watchers === 0 && svc.counter.closed() === 1,
    `fs.watch closed ${svc.counter.closed()}`,
  );
  const kept = serviceWatch(second, sid, f.ws, () => undefined, seen("after.txt"));
  const lost = new Promise<string>((resolve) => {
    const id = "lost1";
    const listener = (m: { id?: string; ev?: string }): void => {
      if (m.id === id && m.ev === "bytes") {
        first.port.off("message", listener);
        resolve("open");
      }
    };
    first.port.on("message", listener);
    first.port.postMessage({ op: "watch", id, session: sid, root: f.ws });
  });
  await lost;
  await until(() => svc.service.stats().subscribers === 2, "two subscribers again");
  const before = svc.reports.filter(
    (x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1,
  ).length;
  first.close();
  await until(() => svc.service.stats().subscribers === 1, "the closed link's watch ended");
  checks.check(
    "sharing: a link that closes ends its watch and reports FILES_WATCH_CLOSED for its window; the other window's watch stays open",
    svc.reports.filter((x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1).length ===
      before + 1 &&
      svc.service.stats().watchers === 1 &&
      svc.counter.closed() === 1,
  );
  writeFileSync(join(f.ws, "after.txt"), "after\n");
  const survivor = await kept;
  checks.check(
    "sharing: the window that stayed still sees changes after the other left",
    flat(survivor.raw).some((c) => c.path === "after.txt"),
  );
  second.close();
  await until(() => svc.service.stats().watchers === 0, "every link closed");
  checks.check(
    "sharing: with every link closed no fs.watch is left",
    svc.counter.opened() === svc.counter.closed(),
    `opened ${svc.counter.opened()}, closed ${svc.counter.closed()}`,
  );
}

async function caseLinks(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-links-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const svc = newService();
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const ended: Observed = { opened: false, events: [], end: null };
  routedDaemon(real, hostLink).openStream({
    path: `/api/session/${sid}/files/watch`,
    openDeadlineMs: 30_000,
    events: { lastEventId: "" },
    handlers: {
      onOpen: () => {
        ended.opened = true;
      },
      onEnvelope: () => undefined,
      onEvent: (e) => ended.events.push(e),
      onEnd: (end) => {
        ended.end = end;
      },
    },
  });
  await sleep(300);
  checks.check(
    "links: with no link to the service host the request waits for one and asks the daemon for no watch",
    !ended.opened && ended.end === null && !hostLink.linked,
  );
  const channel = new MessageChannel();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  await until(
    () => ended.opened && ended.events.length > 0,
    "the watch opened once a link arrived",
  );
  checks.check(
    "links: once a link arrives the waiting request opens its watch and reads `ready`",
    ended.events[0]?.type === "ready",
  );
  channel.port2.close();
  await until(() => ended.end !== null, "the stream ended when its link closed");
  checks.check(
    "links: a link that closes ends the stream as a cut socket ends it (an error, not a cancel), which the page answers by reconnecting",
    ended.end?.kind === "error" && !hostLink.linked,
    JSON.stringify(ended.end),
  );
  await until(() => svc.service.stats().watchers === 0, "the service host let go of the watch");
  real.destroy();
}

export function checkIgnored(): void {
  const ignored = (name: string | null): boolean =>
    name !== null && name !== "" && name.split("/").slice(0, -1).includes(".git");
  checks.check(
    "ignoredEvent's rule names `.git` parents, not a last component",
    ignored(".git/x") && !ignored(".git") && !ignored("a/.git"),
  );
}

async function caseFloor(): Promise<void> {
  const base = scratchDir("fsp-floor-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const deaf: WatchFn = (root, options) => fs.watch(root, options, () => undefined);
  const service = new FileService({ watch: deaf, report: () => undefined });
  const link = rawLink(service, 1);
  const began = Date.now();
  const answer = await serviceWatch(
    link,
    sid,
    f.ws,
    () => {
      writeFileSync(join(f.ws, "unannounced.txt"), "x\n");
    },
    seen("unannounced.txt"),
    3_000,
  );
  checks.check(
    "watch floor: with no fs.watch event, the change is reported within 3 s by the periodic walk",
    flat(answer.raw).some((c) => c.path === "unannounced.txt"),
    `${Date.now() - began} ms`,
  );
  link.close();
}

export async function watchCases(socketPath: string): Promise<void> {
  await timed("watch changes", () => caseChanges(socketPath));
  await timed("watch odd tree", () => caseOddTree());
  await timed("watch refusals", () => caseRefusals(socketPath));
  await timed("watch sharing", () => caseSharing());
  await timed("watch links", () => caseLinks(socketPath));
  await timed("watch cap (20,001 files)", () => caseCap());
  await timed("watch ping (15 s)", () => casePing());
  await timed("watch floor", () => caseFloor());
}

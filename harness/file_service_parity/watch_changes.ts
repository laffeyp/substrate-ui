// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a watch reports, the same from both sides: the changes of a burst of writes; the ping of a
// quiet stream after 15 s; a tree past 20,000 files, cut where the daemon's walk cuts it; and the
// walk's rules on links, `.git` files and folders, the server's temporary names and non-ASCII
// names.

import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { MessageChannel } from "node:worker_threads";
import { PING_FRAME } from "../../src/service_host/watch";
import { Signal } from "../../src/shared/signals.gen";
import { DaemonRequests } from "../../src/window_host/requests";
import { ServiceLink } from "../../src/window_host/service_link";
import { SseParser } from "../../src/window_host/sse_parser";
import { scratchDir } from "../library/scratch_folders";
import { hash, row, checks } from "./report";
import { newService, rawLink } from "./service_links";
import { session } from "./test_daemon";
import {
  EXPECTED_CHANGES,
  READY_12,
  answerHash,
  checkAnswer,
  daemonWatch,
  dataFrames,
  eventChanges,
  flat,
  readyOf,
  routedWatch,
  seen,
  serviceWatch,
  sorted,
  writeScript,
  type Answer,
} from "./watch_streams";
import { put, repoWorkspace } from "./workspaces";
import { hostEnd } from "../library/host_ports";

export async function caseChanges(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-changes-");
  const d = repoWorkspace(join(base, "daemon"));
  const s = repoWorkspace(join(base, "service"));
  const r = repoWorkspace(join(base, "routed"));
  const [sd, ss, sr] = [await session(d.ws), await session(s.ws), await session(r.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const daemonAnswer = await daemonWatch(sd, () => writeScript(d), seen("zz_last.txt"));
  const serviceAnswer = await serviceWatch(
    link,
    ss,
    s.ws,
    () => writeScript(s),
    seen("zz_last.txt"),
  );
  checkAnswer("watch, the daemon", daemonAnswer, READY_12);
  checkAnswer("watch, the service host", serviceAnswer, READY_12);
  const union = (a: Answer): string => JSON.stringify(sorted(flat(a.raw)));
  checks.check(
    "watch: the daemon's changes are 652's five, the walk's leavings out",
    union(daemonAnswer) === JSON.stringify(sorted(EXPECTED_CHANGES)),
    union(daemonAnswer),
  );
  checks.check(
    "watch: the service host's changes equal the daemon's, byte for byte",
    union(serviceAnswer) === union(daemonAnswer),
    union(serviceAnswer),
  );
  checks.check(
    "watch: the ready frame and the head equal the daemon's",
    readyOf(serviceAnswer.raw) === readyOf(daemonAnswer.raw) &&
      JSON.stringify(serviceAnswer.headers) === JSON.stringify(daemonAnswer.headers),
  );
  row(
    "watch",
    "ready, then changes (652: the stream streams ready then the changes)",
    answerHash(daemonAnswer),
    answerHash(serviceAnswer),
  );
  link.close();

  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  svc.service.attachHostLink(2, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  const routed = await routedWatch(
    real,
    hostLink,
    sr,
    () => writeScript(r),
    (events) => eventChanges(events).some((c) => c.path === "zz_last.txt"),
  );
  const readyEvent = routed.events[0];
  checks.check(
    "watch, routed by the window host: the page's EventSource opens, then reads `ready` first with the daemon's data",
    routed.opened &&
      readyEvent?.type === "ready" &&
      readyEvent.data === JSON.stringify({ files: 12, truncated: false }),
    JSON.stringify(readyEvent),
  );
  checks.check(
    "watch, routed: the changes it reads are the daemon's, sorted",
    JSON.stringify(sorted(eventChanges(routed.events))) === union(daemonAnswer),
    JSON.stringify(eventChanges(routed.events)),
  );
  checks.check(
    "watch, routed: no event carries an id or a type other than ready and message",
    routed.events.every(
      (e) => (e.type === "ready" || e.type === "message") && e.lastEventId === "",
    ),
  );
  const daemonEvents = new SseParser().push(Buffer.from(daemonAnswer.raw));
  checks.check(
    "watch, routed: the events equal what the daemon's own bytes parse to, by type and data",
    JSON.stringify(sorted(eventChanges(routed.events))) ===
      JSON.stringify(sorted(eventChanges(daemonEvents))) &&
      daemonEvents[0]?.data === readyEvent?.data,
  );
  row(
    "watch",
    "the page's events through the window host",
    hash(JSON.stringify(sorted(eventChanges(daemonEvents)))),
    hash(JSON.stringify(sorted(eventChanges(routed.events)))),
  );

  await sleep(100);
  const opened = svc.reports.filter((x) => x.name === Signal.FILES_WATCH_OPENED);
  checks.check(
    "watch: FILES_WATCH_OPENED is reported with the session, 12 files and not truncated (652's pin)",
    opened.some(
      (x) =>
        x.window === 1 &&
        x.name === Signal.FILES_WATCH_OPENED &&
        x.payload.session_id === ss &&
        x.payload.files === 12 &&
        !x.payload.truncated,
    ),
    JSON.stringify(opened),
  );
  const closedTag = svc.reports.filter(
    (x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1,
  );
  checks.check(
    "watch: FILES_WATCH_CLOSED is reported when the stream is cancelled, counting the change events it sent",
    closedTag.length === 1 &&
      closedTag[0].name === Signal.FILES_WATCH_CLOSED &&
      closedTag[0].payload.change_events === dataFrames(serviceAnswer.raw).length,
    JSON.stringify(closedTag),
  );
  channel.port1.close();
  real.destroy();
}

export async function casePing(): Promise<void> {
  const base = scratchDir("fsp-ping-");
  const d = repoWorkspace(join(base, "daemon"));
  const s = repoWorkspace(join(base, "service"));
  const [sd, ss] = [await session(d.ws), await session(s.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const quiet = (raw: string): boolean => raw.includes(PING_FRAME);
  const t0 = Date.now();
  const [daemonAnswer, serviceAnswer] = await Promise.all([
    daemonWatch(sd, () => undefined, quiet, 30_000),
    serviceWatch(link, ss, s.ws, () => undefined, quiet, 30_000),
  ]);
  const took = Date.now() - t0;
  checks.check(
    "watch, quiet: after 15 s the daemon writes `: ping` and nothing before it but the ready frame",
    daemonAnswer.raw === READY_12 + PING_FRAME,
    JSON.stringify(daemonAnswer.raw),
  );
  checks.check(
    "watch, quiet: the service host writes the same bytes",
    serviceAnswer.raw === daemonAnswer.raw,
    JSON.stringify(serviceAnswer.raw),
  );
  checks.check(
    "watch, quiet: both pinged at 15 s or after (the daemon within its next 0.5 s poll)",
    took >= 14_900 && took < 20_000,
    `${took} ms`,
  );
  row(
    "watch",
    "a quiet stream: the ping comment at 15 s",
    hash(daemonAnswer.raw),
    hash(serviceAnswer.raw),
  );
  link.close();
}

export async function caseCap(): Promise<void> {
  const base = scratchDir("fsp-cap-");
  const make = (name: string): { ws: string } => {
    const ws = join(base, name);
    mkdirSync(ws, { recursive: true });
    for (let n = 0; n <= 20_000; n++) writeFileSync(join(ws, `f${String(n).padStart(5, "0")}`), "");
    return { ws };
  };
  const d = make("daemon");
  const s = make("service");
  const [sd, ss] = [await session(d.ws), await session(s.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const READY_CUT = `event: ready\ndata: ${JSON.stringify({ files: 20_000, truncated: true })}\n\n`;
  const touch = (root: string) => async (): Promise<void> => {
    writeFileSync(join(root, "f20000"), "dropped");
    await sleep(1_500);
    writeFileSync(join(root, "f19999"), "kept");
  };
  const daemonAnswer = await daemonWatch(sd, touch(d.ws), seen("f19999"), 60_000);
  const serviceAnswer = await serviceWatch(link, ss, s.ws, touch(s.ws), seen("f19999"), 60_000);
  checks.check(
    "watch, 20,001 files: the daemon says 20,000 and truncated",
    readyOf(daemonAnswer.raw) === READY_CUT,
    readyOf(daemonAnswer.raw),
  );
  checks.check(
    "watch, 20,001 files: the service host says the same, byte for byte",
    readyOf(serviceAnswer.raw) === READY_CUT,
    readyOf(serviceAnswer.raw),
  );
  const only = (a: Answer): string => JSON.stringify(sorted(flat(a.raw)));
  checks.check(
    "watch, 20,001 files: a change to the dropped file reports nothing and to the kept one reports it, on both sides",
    only(daemonAnswer) === only(serviceAnswer) &&
      only(serviceAnswer) === JSON.stringify([{ path: "f19999", change: "modified" }]),
    only(serviceAnswer),
  );
  row(
    "watch",
    "a tree past 20,000 files (652: the walk stops at 20000 and says so)",
    answerHash(daemonAnswer),
    answerHash(serviceAnswer),
  );
  link.close();
}

export async function caseOddTree(): Promise<void> {
  const base = scratchDir("fsp-odd-");
  const make = (name: string): string => {
    const ws = join(base, name);
    const other = join(base, `${name}-other`);
    mkdirSync(join(other, "inner"), { recursive: true });
    writeFileSync(join(other, "inner", "x.txt"), "x");
    mkdirSync(join(ws, "sub", "deep"), { recursive: true });
    mkdirSync(join(ws, ".git", "objects"), { recursive: true });
    mkdirSync(join(ws, ".substrate-write-dir"), { recursive: true });
    put(ws, {
      "a.txt": "a",
      "Z.txt": "z",
      "é.txt": "e",
      "日本.txt": "j",
      "😀.txt": "s",
      "sub/.git": "gitdir: elsewhere\n",
      "sub/deep/c.txt": "c",
      ".git/config": "ignored",
      ".git/objects/o": "ignored",
      ".substrate-write-dir/inside.txt": "counted",
      ".substrate-write-file": "left out",
    });
    symlinkSync(join(other, "inner"), join(ws, "link_dir"));
    symlinkSync(join(other, "inner"), join(ws, "sub", ".git-link"));
    symlinkSync(join(other, "inner"), join(ws, "sub", "deep", ".git"));
    symlinkSync(join(base, "no-such-target"), join(ws, "broken"));
    return ws;
  };
  const d = make("daemon");
  const s = make("service");
  const [sd, ss] = [await session(d), await session(s)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const any = (raw: string): boolean => raw.includes("\n\n");
  const daemonAnswer = await daemonWatch(sd, () => undefined, any);
  const serviceAnswer = await serviceWatch(link, ss, s, () => undefined, any);
  checks.check(
    "watch, an odd tree: the same ready frame (links listed and not followed, `.git` folders out, a `.git` file in)",
    readyOf(serviceAnswer.raw) === readyOf(daemonAnswer.raw),
    `daemon ${JSON.stringify(readyOf(daemonAnswer.raw))}, service ${JSON.stringify(readyOf(serviceAnswer.raw))}`,
  );
  row(
    "watch",
    "an odd tree: links, .git file and folder, temporary names, non-ASCII",
    hash(readyOf(daemonAnswer.raw)),
    hash(readyOf(serviceAnswer.raw)),
  );
  link.close();
}

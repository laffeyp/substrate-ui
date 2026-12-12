// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import {
  PortClosedHost,
  PortClosedReason,
  PortOpenedHost,
  PortOpenedReason,
  ServiceHostStartedReason,
  ServiceHostStoppedReason,
  Signal,
  WindowHostStartedReason,
  WindowHostStoppedReason,
  type SignalPayloads,
} from "../../electron/signals.gen";
import { traceRecords } from "../library/trace_reading";
import type { Launch } from "../library/launch";

/** From a kill to the pane connected again, and to a service port answering from the new host. */
export const RECOVER_BOUND = 5_000;
/** Main's wall clock for a record against this process's for the kill: records written just before
 *  it are not the kill's. */
export const CLOCK_SLACK = 50;
export const PANES = [1, 2];

export interface Rec<K extends Signal = Signal> {
  proc_seq: number;
  wall: string;
  window_id: number | null;
  pane_id?: number | null;
  name: K;
  payload: SignalPayloads[K];
}

export const readRecs = (launch: Launch, file: string): Rec[] => {
  try {
    return traceRecords<Rec>(launch.state, file);
  } catch {
    return [];
  }
};
const at = (rec: Rec): number => Date.parse(rec.wall);
/** The records named `tag` written in [from, to), in the order written. */
export function named<K extends Signal>(
  recs: Rec[],
  tag: K,
  from = -Infinity,
  to = Infinity,
): Rec<K>[] {
  return recs.filter((rec): rec is Rec<K> => rec.name === tag && at(rec) >= from && at(rec) < to);
}

// ── the kills ─────────────────────────────────────────────────────────────────────────────────

export type KillKind = "window-term" | "window-kill" | "service-kill";
export interface Kill {
  kind: KillKind;
  signal: "SIGTERM" | "SIGKILL";
  at: number;
  pid: number;
  until: number;
}
export const isWindowKind = (kind: KillKind): boolean => kind !== "service-kill";
export const isWindowKill = (kill: Kill): boolean => isWindowKind(kill.kind);

// ── what main's trace and the windows' traces say after the run ───────────────────────────

interface Seqs {
  batches: number;
  envelopes: number;
  lastSeq: number;
  gaps: number;
  dups: number;
}
/** One pane's STREAM_BATCH_FOLDED records over the whole run: do they run on from where each left
 *  off? */
function seqRun(window: Rec[], pane: number): Seqs {
  const run: Seqs = { batches: 0, envelopes: 0, lastSeq: -1, gaps: 0, dups: 0 };
  let next = -1;
  const folded = named(window, Signal.STREAM_BATCH_FOLDED);
  for (const rec of folded.filter((one) => one.pane_id === pane)) {
    const { count, first_seq: first, last_seq: last } = rec.payload;
    run.batches++;
    run.envelopes += count;
    if (next >= 0 && first > next) run.gaps += first - next;
    if (next >= 0 && first < next) run.dups += next - first;
    next = Math.max(next, last + 1);
    run.lastSeq = Math.max(run.lastSeq, last);
  }
  return run;
}

const sameSet = (found: (number | undefined)[], want: number[]): boolean =>
  JSON.stringify([...found].sort()) === JSON.stringify([...want].sort());

/** Window `one`'s host stopped once in the range, crashed, with the killed pid; no other window's
 *  host did. */
function stoppedFindings(
  stopped: Rec<Signal.WINDOW_HOST_STOPPED>[],
  one: number,
  kill: Kill,
): string[] {
  const [rec] = stopped;
  const good =
    stopped.length === 1 &&
    rec.payload.window_id === one &&
    rec.payload.pid === kill.pid &&
    rec.payload.reason === WindowHostStoppedReason.CRASHED;
  return good
    ? []
    : [
        `WINDOW_HOST_STOPPED was ${JSON.stringify(stopped.map((one_) => one_.payload))}, ` +
          `expected window ${one} pid ${kill.pid} crashed, once`,
      ];
}

/** Window `one`'s host started once in the range, restarted, with a pid other than the killed
 *  one. */
function startedFindings(
  started: Rec<Signal.WINDOW_HOST_STARTED>[],
  one: number,
  kill: Kill,
): string[] {
  const [rec] = started;
  const good =
    started.length === 1 &&
    rec.payload.window_id === one &&
    rec.payload.reason === WindowHostStartedReason.RESTARTED &&
    rec.payload.pid !== kill.pid;
  return good
    ? []
    : [
        `WINDOW_HOST_STARTED was ${JSON.stringify(started.map((one_) => one_.payload))}, ` +
          `expected window ${one}, restarted, a new pid, once`,
      ];
}

/** The stop and the start of window `one`'s host in a kill's range, the stop first, and no other
 *  window's host. */
function hostPairFindings(main: Rec[], one: number, kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const stopped = named(main, Signal.WINDOW_HOST_STOPPED, from, to);
  const started = named(main, Signal.WINDOW_HOST_STARTED, from, to);
  const problems = [...stoppedFindings(stopped, one, kill), ...startedFindings(started, one, kill)];
  if (problems.length === 0 && stopped[0].proc_seq > started[0].proc_seq) {
    problems.push("WINDOW_HOST_STARTED came before WINDOW_HOST_STOPPED");
  }
  return problems;
}

/** A window host kill, in main.jsonl: window 1's host stops and a new one starts; no other host
 *  does; the panes' two ports close and open again for window 1 only. */
function windowKillFindings(main: Rec[], one: number, kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const problems = hostPairFindings(main, one, kill);
  const service = [
    ...named(main, Signal.SERVICE_HOST_STOPPED, from, to),
    ...named(main, Signal.SERVICE_HOST_STARTED, from, to),
  ];
  if (service.length > 0) {
    problems.push(`the service host was touched: ${service.map((rec) => rec.name).join(", ")}`);
  }
  // A window host's ports are its panes' (pane_id) and, since sprint 689, its window's own link
  // (window_id, no pane_id).
  // Sprint 712: the window host's link to the service host (host_link, window_id) is a third
  // kind; it ends with the host and is made again.
  const closed = named(main, Signal.PORT_CLOSED, from, to);
  const opened = named(main, Signal.PORT_OPENED, from, to);
  const closedLinks = closed.filter((rec) => rec.payload.host === PortClosedHost.HOST_LINK);
  const openedLinks = opened.filter((rec) => rec.payload.host === PortOpenedHost.HOST_LINK);
  const closedPorts = closed.filter((rec) => rec.payload.host !== PortClosedHost.HOST_LINK);
  const openedPorts = opened.filter((rec) => rec.payload.host !== PortOpenedHost.HOST_LINK);
  const ofPane = (rec: Rec<Signal.PORT_CLOSED> | Rec<Signal.PORT_OPENED>) =>
    rec.payload.pane_id !== undefined;
  problems.push(
    ...portFindings(
      closedPorts.filter(ofPane),
      openedPorts.filter(ofPane),
      PortClosedHost.WINDOW_HOST,
      PortOpenedHost.WINDOW_HOST,
      [one],
      "pane_id",
      PANES,
    ),
  );
  problems.push(
    ...portFindings(
      closedPorts.filter((rec) => !ofPane(rec)),
      openedPorts.filter((rec) => !ofPane(rec)),
      PortClosedHost.WINDOW_HOST,
      PortOpenedHost.WINDOW_HOST,
      [one],
      "window_id",
      [one],
    ),
  );
  problems.push(
    ...portFindings(
      closedLinks,
      openedLinks,
      PortClosedHost.HOST_LINK,
      PortOpenedHost.HOST_LINK,
      [one],
      "window_id",
      [one],
    ),
  );
  if (
    closedPorts.length > 0 &&
    openedPorts.length > 0 &&
    Math.max(...closedPorts.map((rec) => rec.proc_seq)) >
      Math.min(...openedPorts.map((rec) => rec.proc_seq))
  ) {
    problems.push(
      "a PORT_OPENED came before the last PORT_CLOSED (panes and window link together)",
    );
  }
  return problems;
}

/** Ports in a kill's range: the right host kind, host_restarted, for the named windows only and
 *  one port per named key. */
function portFindings(
  closed: Rec<Signal.PORT_CLOSED>[],
  opened: Rec<Signal.PORT_OPENED>[],
  closedHost: PortClosedHost,
  openedHost: PortOpenedHost,
  windows: number[],
  key: "pane_id" | "window_id",
  keys: number[],
): string[] {
  const problems: string[] = [];
  const closeOk = closed.every(
    (rec) =>
      rec.payload.host === closedHost &&
      rec.payload.reason === PortClosedReason.HOST_RESTARTED &&
      windows.includes(rec.window_id ?? -1),
  );
  const openOk = opened.every(
    (rec) =>
      rec.payload.host === openedHost &&
      rec.payload.reason === PortOpenedReason.HOST_RESTARTED &&
      windows.includes(rec.window_id ?? -1),
  );
  if (
    !closeOk ||
    !sameSet(
      closed.map((rec) => rec.payload[key]),
      keys,
    )
  ) {
    problems.push(
      `PORT_CLOSED was ${JSON.stringify(closed.map((rec) => [rec.window_id, rec.payload]))}, ` +
        `expected ${closedHost} host_restarted for window(s) ${windows.join(",")} ` +
        `${key} ${keys.join(",")} only`,
    );
  }
  if (
    !openOk ||
    !sameSet(
      opened.map((rec) => rec.payload[key]),
      keys,
    )
  ) {
    problems.push(
      `PORT_OPENED was ${JSON.stringify(opened.map((rec) => [rec.window_id, rec.payload]))}, ` +
        `expected ${openedHost} host_restarted for window(s) ${windows.join(",")} ` +
        `${key} ${keys.join(",")} only`,
    );
  }
  if (
    closed.length > 0 &&
    opened.length > 0 &&
    Math.max(...closed.map((rec) => rec.proc_seq)) > Math.min(...opened.map((rec) => rec.proc_seq))
  ) {
    problems.push("a PORT_OPENED came before the last PORT_CLOSED");
  }
  return problems;
}

/** The service host kill, in main.jsonl: the service host stops (crashed) and a new one starts
 *  (restarted); no window host does; each window's service port closes and opens again. */
function serviceKillFindings(main: Rec[], windows: number[], kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const stopped = named(main, Signal.SERVICE_HOST_STOPPED, from, to);
  const started = named(main, Signal.SERVICE_HOST_STARTED, from, to);
  const problems: string[] = [];
  if (
    stopped.length !== 1 ||
    stopped[0].payload.pid !== kill.pid ||
    stopped[0].payload.reason !== ServiceHostStoppedReason.CRASHED
  ) {
    problems.push(
      `SERVICE_HOST_STOPPED was ${JSON.stringify(stopped.map((rec) => rec.payload))}, ` +
        `expected pid ${kill.pid} crashed, once`,
    );
  }
  if (
    started.length !== 1 ||
    started[0].payload.reason !== ServiceHostStartedReason.RESTARTED ||
    started[0].payload.pid === kill.pid
  ) {
    problems.push(
      `SERVICE_HOST_STARTED was ${JSON.stringify(started.map((rec) => rec.payload))}, ` +
        "expected restarted, a new pid, once",
    );
  }
  const windowHosts = [
    ...named(main, Signal.WINDOW_HOST_STOPPED, from, to),
    ...named(main, Signal.WINDOW_HOST_STARTED, from, to),
  ];
  if (windowHosts.length > 0) {
    const touched = windowHosts.map((rec) => `${rec.name} window ${String(rec.payload.window_id)}`);
    problems.push(`a window host was touched: ${touched.join(", ")}`);
  }
  const closed = named(main, Signal.PORT_CLOSED, from, to);
  const opened = named(main, Signal.PORT_OPENED, from, to);
  problems.push(
    ...portFindings(
      closed.filter((rec) => rec.payload.host !== PortClosedHost.HOST_LINK),
      opened.filter((rec) => rec.payload.host !== PortOpenedHost.HOST_LINK),
      PortClosedHost.SERVICE_HOST,
      PortOpenedHost.SERVICE_HOST,
      windows,
      "window_id",
      windows,
    ),
  );
  // Sprint 712: each window's host link, between its window host and the service host, closes
  // with the service host and opens again to the new one.
  problems.push(
    ...portFindings(
      closed.filter((rec) => rec.payload.host === PortClosedHost.HOST_LINK),
      opened.filter((rec) => rec.payload.host === PortOpenedHost.HOST_LINK),
      PortClosedHost.HOST_LINK,
      PortOpenedHost.HOST_LINK,
      windows,
      "window_id",
      windows,
    ),
  );
  return problems;
}

/** Window 1's two panes in one kill's range: STREAM_RECONNECTING once, then STREAM_ATTACHED once,
 *  within RECOVER_BOUND of the kill. */
function paneTraceFindings(window1: Rec[], kill: Kill): string[] {
  const [from, to] = [kill.at - CLOCK_SLACK, kill.until];
  const problems: string[] = [];
  for (const pane of PANES) {
    const reconnecting = named(window1, Signal.STREAM_RECONNECTING, from, to);
    const lost = reconnecting.filter((rec) => rec.pane_id === pane);
    const attached = named(window1, Signal.STREAM_ATTACHED, from, to);
    const back = attached.filter((rec) => rec.pane_id === pane);
    if (lost.length !== 1 || back.length !== 1) {
      problems.push(
        `pane ${pane} drew STREAM_RECONNECTING ${lost.length} time(s) and ` +
          `STREAM_ATTACHED ${back.length}, expected once each`,
      );
    } else if (at(back[0]) - kill.at > RECOVER_BOUND || back[0].proc_seq < lost[0].proc_seq) {
      problems.push(
        `pane ${pane}'s STREAM_ATTACHED came ${at(back[0]) - kill.at} ms after the kill, ` +
          "or before its STREAM_RECONNECTING",
      );
    }
  }
  return problems;
}

/** The whole run's trace against the claim. */
export function traceFindings(
  launch: Launch,
  ids: [number, number],
  kills: Kill[],
): { problems: string[]; seen: string[] } {
  const [one, two] = ids;
  const main = readRecs(launch, "main.jsonl");
  const window1 = readRecs(launch, `window-${one}.jsonl`);
  const window2 = readRecs(launch, `window-${two}.jsonl`);
  const problems: string[] = [];
  for (const entry of kills) {
    const found = isWindowKill(entry)
      ? [...windowKillFindings(main, one, entry), ...paneTraceFindings(window1, entry)]
      : serviceKillFindings(main, [one, two], entry);
    problems.push(...found.map((message) => `${entry.kind}: ${message}`));
  }
  // Window 2 is judged from the launch to the end of the last kill (`until`, taken before
  // `app.close()`). The quit is not a host's death: main ends the daemon first, the daemon exits
  // once its sweep has ended every session, and a stream whose thread had not yet polled the
  // record's RunFinalised ends without its `end` event, so every pane of every window draws
  // STREAM_RECONNECTING as the daemon goes (sprint 705: window 2's two at t=36.413, 112 ms after
  // SERVER_STOPPED and 1 ms before SERVER_EXITED, with window 1's two; none at any of the three
  // kills). It is counted and printed below, not judged.
  const judgedTo = kills[kills.length - 1].until;
  const lost2 = named(window2, Signal.STREAM_RECONNECTING, -Infinity, judgedTo).length;
  if (lost2 > 0) {
    problems.push(`window 2 drew STREAM_RECONNECTING ${lost2} time(s) before the quit`);
  }
  const atQuit = [
    ["window 1", window1],
    ["window 2", window2],
  ]
    .map(
      ([label, recs]) =>
        `${label as string} ${named(recs as Rec[], Signal.STREAM_RECONNECTING, judgedTo).length}`,
    )
    .join(", ");
  const seen: string[] = [
    "STREAM_RECONNECTING at the quit, after the last kill (the daemon's exit, not judged): " +
      atQuit,
  ];
  for (const [label, recs] of [
    ["window 1", window1],
    ["window 2", window2],
  ] as const) {
    for (const pane of PANES) {
      const run = seqRun(recs, pane);
      seen.push(
        `${label} pane ${pane}: ${run.batches} batches, ${run.envelopes} envelopes to seq ` +
          `${run.lastSeq}, ${run.gaps} gap(s), ${run.dups} duplicate(s)`,
      );
      if (run.gaps > 0 || run.dups > 0 || run.envelopes !== run.lastSeq + 1) {
        problems.push(
          `${label} pane ${pane}'s envelopes were not contiguous: ${JSON.stringify(run)}`,
        );
      }
    }
  }
  seen.push(
    `main: ${named(main, Signal.WINDOW_HOST_STARTED).length} WINDOW_HOST_STARTED, ` +
      `${named(main, Signal.WINDOW_HOST_STOPPED).length} WINDOW_HOST_STOPPED, ` +
      `${named(main, Signal.SERVICE_HOST_STARTED).length} SERVICE_HOST_STARTED, ` +
      `${named(main, Signal.SERVICE_HOST_STOPPED).length} SERVICE_HOST_STOPPED, ` +
      `${named(main, Signal.PORT_OPENED).length} PORT_OPENED, ` +
      `${named(main, Signal.PORT_CLOSED).length} PORT_CLOSED`,
  );
  return { problems, seen };
}

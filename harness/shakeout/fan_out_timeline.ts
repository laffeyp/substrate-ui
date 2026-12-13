// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";
import { PaneDrawnConnection, Signal } from "../../web/vocabulary/signals.gen";
import { TaskStatus } from "../../web/vocabulary/statuses.gen";
import { vmTapeScript } from "../library/window_reading";
import { median } from "../library/statistics";
import { Network, type Tracked } from "../library/request_tracker";
import { sleep } from "../library/step_verdicts";
import { mostAtOnce } from "./pool_occupancy";

export const TICK = 50;

export interface PaneRead {
  id: number;
  sessionId: string | null;
  viewOnly: string | null;
  connection: string;
  envelopes: number;
  runs: { run_id: string; running: boolean }[];
  tasks: { task_id: string; running: boolean }[];
}
interface TapeRead {
  paneId: number;
  tag: string;
  at: number;
  payload: Record<string, unknown>;
}
interface Sample {
  panes: PaneRead[];
  tape: TapeRead[];
}

const TAGS = [
  Signal.DELEGATE_CHILD_STARTED,
  Signal.RUN_STARTED,
  Signal.STREAM_ATTACHED,
  Signal.PANE_OPENED,
  Signal.RECORD_OPENED,
];

const sample = (win: Page, since: number) =>
  win.evaluate<Sample>(`(function () {
  var vm = window.__vm, out = { panes: [], tape: [] };
  vm.paneIds().forEach(function (id) {
    var s = vm.get(id).snapshot();
    out.panes.push({ id: id, sessionId: s.sessionId, viewOnly: s.viewOnly, connection: s.connection, envelopes: s.rawEnvelopes.length,
      runs: s.runs.map(function (r) { return { run_id: r.run_id, running: !!r.running }; }),
      tasks: s.backgroundTasks.map(function (t) { return { task_id: t.task_id, running: t.status === ${JSON.stringify(TaskStatus.RUNNING)} }; }) });
  });
  ${vmTapeScript(since, TAGS)}
  return out;
})()`);

export interface Born {
  startAt: number;
  paneSeen: number | null;
  attached: number | null;
  pane: number | null;
}

/** What the window did, read from its panes and its event tape every 50 ms while the fan-out runs.
 */
export class Timeline {
  readonly children = new Map<string, Born>();
  readonly runs: { runId: string; born: Born }[] = [];
  readonly paneOpened = new Map<number, string>();
  /** When each pane's window wrote STREAM_ATTACHED: a stream that ends within a sample (a build
   * that ends at once) is seen connected by no 50 ms read, and was attached all the same. */
  private readonly attachedAt = new Map<number, number>();
  last: Sample = { panes: [], tape: [] };
  private readonly seen = new Set<string>();
  private since = 0;
  private running = false;
  private loop: Promise<void> = Promise.resolve();

  constructor(
    private readonly win: Page,
    private readonly fanPane: number,
    private readonly known: Set<number>,
  ) {}

  begin(): void {
    this.since = Date.now();
    this.running = true;
    this.loop = (async () => {
      while (this.running) {
        await this.tick().catch(() => undefined);
        await sleep(TICK);
      }
    })();
  }

  async end(): Promise<void> {
    this.running = false;
    await this.loop;
  }

  fan(): PaneRead | undefined {
    return this.last.panes.find((pane) => pane.id === this.fanPane);
  }

  private async tick(): Promise<void> {
    const now = Date.now();
    const read = await sample(this.win, this.since);
    this.last = read;
    for (const entry of read.tape) this.take(entry);
    for (const pane of read.panes) this.bindChild(pane, now);
    const runPanes = read.panes.filter(
      (pane) =>
        pane.viewOnly !== null &&
        !this.known.has(pane.id) &&
        ![...this.children.values()].some((child) => child.pane === pane.id),
    );
    runPanes.forEach((pane, index) => {
      if (this.runs[index]) this.mark(this.runs[index].born, pane, now);
    });
  }

  /** One window event, once: a child announced, a run started, a pane opened. */
  private take(entry: TapeRead): void {
    const key = `${entry.paneId}|${entry.tag}|${entry.at}|${JSON.stringify(entry.payload)}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    const born: Born = { startAt: entry.at, paneSeen: null, attached: null, pane: null };
    if (entry.tag === String(Signal.DELEGATE_CHILD_STARTED))
      this.children.set(String(entry.payload.session_id), born);
    else if (entry.tag === String(Signal.RUN_STARTED))
      this.runs.push({ runId: String(entry.payload.run_id), born });
    else if (entry.tag === String(Signal.PANE_OPENED))
      this.paneOpened.set(entry.paneId, String(entry.payload.cause));
    else if (entry.tag === String(Signal.STREAM_ATTACHED) && !this.attachedAt.has(entry.paneId))
      this.attachedAt.set(entry.paneId, entry.at);
  }

  private bindChild(pane: PaneRead, now: number): void {
    const child = pane.sessionId ? this.children.get(pane.sessionId) : undefined;
    if (child && pane.id !== this.fanPane) this.mark(child, pane, now);
  }

  /** The pane showing a child or a run: seen at its first sample, attached at the first sample that
   * reads connected. */
  private mark(born: Born, pane: PaneRead, now: number): void {
    born.pane = pane.id;
    born.paneSeen ??= now;
    if (pane.connection === String(PaneDrawnConnection.CONNECTED)) born.attached ??= now;
    const wrote = this.attachedAt.get(pane.id);
    if (wrote !== undefined && wrote >= born.startAt) born.attached ??= wrote;
  }
}

const ROUTES: [string, RegExp][] = [
  ["/children", /\/children$/],
  ["/runs", /\/runs$/],
  ["/tasks", /\/tasks$/],
];

/** The poll routes' requests from the window: count, rate over the span first to last, median gap,
 * slowest answer, most held open at once. */
export function pollRates(net: Network, fan: string): number {
  let total = 0;
  console.log(
    "fanout_and_polls: poll rates, GET requests the window sent by route (the fan-out session, then every other pane's attach-time reads):",
  );
  for (const [name, route] of ROUTES) {
    for (const [who, mine] of [
      ["fan-out session", (entry: Tracked) => entry.path.includes(encodeURIComponent(fan))],
      ["other panes", (entry: Tracked) => !entry.path.includes(encodeURIComponent(fan))],
    ] as const) {
      const hits = net.tracked
        .filter(
          (entry) =>
            entry.win === 1 &&
            entry.method === "GET" &&
            route.test(entry.path.split("?")[0]) &&
            mine(entry),
        )
        .sort((a, b) => a.t0 - b.t0);
      total += who === "fan-out session" ? hits.length : 0;
      const span = hits.length > 1 ? (hits[hits.length - 1].t0 - hits[0].t0) / 1000 : 0;
      const gaps = hits.slice(1).map((entry, index) => entry.t0 - hits[index].t0);
      const slowest = hits.reduce(
        (worst, entry) => Math.max(worst, (entry.tResponse ?? Date.now()) - entry.t0),
        0,
      );
      const unanswered = hits.filter((entry) => entry.tResponse === null).length;
      console.log(
        `  ${name} (${who}): ${hits.length} requests${span > 0 ? `, ${(hits.length / span).toFixed(2)} per second over ${span.toFixed(1)} s, median gap ${median(gaps)} ms` : ""}, slowest answered in ${slowest} ms, most at once ${mostAtOnce(hits)}, ${unanswered} unanswered`,
      );
    }
  }
  return total;
}

export function allPollRequests(net: Network): number {
  return net.tracked.filter(
    (entry) => entry.win === 1 && ROUTES.some(([, route]) => route.test(entry.path.split("?")[0])),
  ).length;
}

// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { Signal } from "../../web/vocabulary/signals.gen";
import type { Launch } from "../library/launch";
import { BOOT_BOUND } from "./window_boot_measure";
import { isTurnPost, type Network } from "../library/request_tracker";
import type { Verdict } from "../library/step_verdicts";
import type { TurnStart } from "../library/streaming_sessions";
import { fileServiceRecords } from "../library/trace_reading";

const TOP_SLOWEST = 20;
const MAX_PENDING_LINES = 40;
const ATTACH_WINDOW_MS = 500;

export interface ReportWindow {
  no: number;
  id: number;
  page: Page | null;
  booted: boolean;
  note: string;
}

export interface ReportRun {
  windows: number;
  panes: number;
  turns: TurnStart;
}

export class FourWindowsReport {
  constructor(
    private readonly net: Network,
    private readonly wins: ReportWindow[],
    private readonly owner: Map<string, { win: number; pane: number }>,
    private readonly run: ReportRun,
  ) {}

  /** Streams open now, per window and in total, as one line. */
  streamLine(): string {
    const per = this.wins
      .filter((host) => !host.page?.isClosed())
      .map((host) => `w${host.no} ${this.net.streamsOpen(host.no).length}`)
      .join(", ");
    return `streams open: ${per}; total ${this.net.streamsOpen().length}`;
  }

  /** The window and pane a request belongs to. A path that names a session
   *  (`/api/session/<id>/...`, `/api/records/<id>/...`) names its pane. A request with no session
   *  in its path (`/api/models`, `/api/bundles`, `/api/workspaces`) is the window's own; when the
   *  same window sent a pane's session read (`GET /api/session/<id>`, which the controller makes
   *  when it attaches) within ATTACH_WINDOW_MS of it, the pane's attach is named. */
  whose(entry: { win: number; path: string; t0: number }): string {
    const named = /^\/api\/(?:session|records)\/([^/?]+)/.exec(entry.path);
    const found = named ? this.owner.get(decodeURIComponent(named[1])) : undefined;
    if (found && found.win === entry.win) return `w${found.win} pane ${found.pane}`;
    const attach = this.net.tracked.find(
      (other) =>
        other.win === entry.win &&
        /^\/api\/session\/[^/?]+$/.test(other.path) &&
        Math.abs(other.t0 - entry.t0) <= ATTACH_WINDOW_MS,
    );
    const attached = attach
      ? this.owner.get(decodeURIComponent(attach.path.slice("/api/session/".length)))
      : undefined;
    if (attached && attached.win === entry.win)
      return `w${entry.win} app-level, sent with pane ${attached.pane}'s attach`;
    return `w${entry.win} app-level (no session in the path)`;
  }

  /** The requests without a response now, each named by window and pane; the held turn POSTs are
   *  not among them (a running turn's POST is answered when the turn parks, so it is held by
   *  design, and the report counts them apart). */
  pendingNames(): string[] {
    const unloaded = this.wins
      .filter((host) => !host.booted && host.note)
      .map(
        (host) =>
          `w${host.no} app-level: the window's own page (its document, module script and stylesheet, requested from the daemon's origin) is ${host.note}`,
      );
    const requests = this.net
      .pendingNow()
      .filter((entry) => !isTurnPost(entry))
      .map(
        (entry) =>
          `${this.whose(entry)}: ${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms; streams open when sent: window ${entry.streamsInWindow}, total ${entry.streamsTotal}`,
      );
    return [...unloaded, ...requests];
  }

  printVerdicts(verdicts: Verdict[]): void {
    console.log(
      "four_windows_load: step | bound ms | took ms | streams open when it started | verdict",
    );
    for (const verdict of verdicts)
      console.log(
        `  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.streams || "-"} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`,
      );
  }

  /** How long each request that was answered waited for its response, by window, and the slowest of
   * all. */
  printQueueTimes(): void {
    const answered = this.net.tracked.filter(
      (entry) => entry.tResponse !== null && entry.type !== "eventsource",
    );
    console.log(
      `four_windows_load: queue time (request sent to first byte), ${answered.length} answered requests that are not streams`,
    );
    for (const host of this.wins) {
      const mine = answered
        .filter((entry) => entry.win === host.no)
        .map((entry) => (entry.tResponse as number) - entry.t0);
      const max = mine.length ? Math.max(...mine) : 0;
      const slow = mine.filter((ms) => ms > 1_000).length;
      console.log(
        `  w${host.no}: ${mine.length} requests, slowest ${max} ms, ${slow} over 1000 ms`,
      );
    }
    const slowest = [...answered]
      .sort((a, b) => (b.tResponse as number) - b.t0 - ((a.tResponse as number) - a.t0))
      .slice(0, TOP_SLOWEST);
    for (const entry of slowest) {
      console.log(
        `  slowest: ${(entry.tResponse as number) - entry.t0} ms | ${this.whose(entry)} | ${entry.method} ${entry.path} (${entry.type}) | streams open when sent: window ${entry.streamsInWindow}, total ${entry.streamsTotal}`,
      );
    }
  }

  printTrace(launch: Launch, verdicts: Verdict[]): void {
    const traces = join(launch.state, "electron", "logs", "traces");
    const boot = readdirSync(traces).sort().pop() as string;
    const names = (file: string) => {
      // A window that never loaded its page wrote no file.
      try {
        return readFileSync(join(traces, boot, file), "utf8")
          .split("\n")
          .filter(Boolean)
          .map((line) => (JSON.parse(line) as { name: string }).name);
      } catch {
        return [];
      }
    };
    const count = (list: string[], tag: Signal) =>
      list.filter((name) => name === String(tag)).length;
    const bootedCounts = this.wins
      .map((host) => `w${host.no} ${count(names(`window-${host.id}.jsonl`), Signal.WINDOW_BOOTED)}`)
      .join(", ");
    const attached = this.wins
      .map(
        (host) =>
          `w${host.no} (id ${host.id}) ${count(names(`window-${host.id}.jsonl`), Signal.STREAM_ATTACHED)}`,
      )
      .join(", ");
    const main = names("main.jsonl");
    const server = fileServiceRecords(launch, [
      Signal.FILES_LISTED,
      Signal.FILE_READ,
      Signal.FILES_SEARCHED,
      Signal.FILE_WRITTEN,
      Signal.FILE_LINES_READ,
      Signal.FILE_BYTES_READ,
      Signal.FILES_WATCH_OPENED,
      Signal.FILES_WATCH_CLOSED,
    ]).map((record) => record.name);
    const quits = count(main, Signal.APP_QUIT_REQUESTED);
    console.log(
      `four_windows_load: trace — STREAM_ATTACHED ${attached}; WINDOW_BOOTED ${bootedCounts}; main: WINDOW_OPENED ${count(main, Signal.WINDOW_OPENED)}, WINDOW_CLOSED ${count(main, Signal.WINDOW_CLOSED)}, APP_QUIT_REQUESTED ${quits}`,
    );
    console.log(
      `four_windows_load: trace — file service: FILES_LISTED ${count(server, Signal.FILES_LISTED)}, FILE_READ ${count(server, Signal.FILE_READ)}, FILES_SEARCHED ${count(server, Signal.FILES_SEARCHED)}, FILE_WRITTEN ${count(server, Signal.FILE_WRITTEN)}, FILE_LINES_READ ${count(server, Signal.FILE_LINES_READ)}, FILE_BYTES_READ ${count(server, Signal.FILE_BYTES_READ)}, FILES_WATCH_OPENED ${count(server, Signal.FILES_WATCH_OPENED)}, FILES_WATCH_CLOSED ${count(server, Signal.FILES_WATCH_CLOSED)}`,
    );
    verdicts.push({
      name: "APP_QUIT_REQUESTED recorded once",
      bound: 1,
      ms: 0,
      ok: quits === 1,
      why: `main.jsonl holds ${quits} APP_QUIT_REQUESTED`,
      streams: "",
    });
    verdicts.push({
      name: `WINDOW_OPENED recorded ${this.run.windows} times`,
      bound: this.run.windows,
      ms: 0,
      ok: count(main, Signal.WINDOW_OPENED) === this.run.windows,
      why: `main.jsonl holds ${count(main, Signal.WINDOW_OPENED)} WINDOW_OPENED`,
      streams: "",
    });
  }

  /** The exit code and what is printed for it. `pending` is what was without a response at the end;
   *  each missed step also holds what was without a response when it missed, read then, since a
   *  later step (the reload, the close) ends some of them. */
  verdict(verdicts: Verdict[], pending: string[], endStreams: string): number {
    const missed = verdicts.filter((entry) => !entry.ok);
    if (missed.length === 0) {
      console.log(
        `four_windows_load: ok — ${this.run.windows} window(s) of ${this.run.panes} streaming panes, turns started from the ${this.run.turns} (peak ${this.net.peakTotal} streams open in all), each window up within ${BOOT_BOUND} ms, each editor read, searched, saved and watched, the extra session replied, the last window reloaded, quit in ${verdicts.find((entry) => entry.name === "quit")?.ms} ms`,
      );
      return 0;
    }
    // A request seen pending at several steps is one request: keep its last reading, which has the
    // greatest age.
    const byRequest = new Map<string, string>();
    for (const line of [...missed.flatMap((entry) => entry.pending ?? []), ...pending])
      byRequest.set(line.split(", pending ")[0], line);
    const waiting = [...byRequest.values()];
    const budget = waiting.length > 0 && missed.some((entry) => entry.name !== "quit");
    console.error(
      `four_windows_load: FAIL (${budget ? "budget" : "not the budget"}) — ${missed.length} step(s) missed; turns started from the ${this.run.turns}; ${endStreams}; ${waiting.length} request(s) pending (${pending.length} at the end)`,
    );
    for (const line of waiting.slice(0, MAX_PENDING_LINES)) console.error(`  pending: ${line}`);
    if (waiting.length > MAX_PENDING_LINES)
      console.error(`  pending: and ${waiting.length - MAX_PENDING_LINES} more`);
    for (const entry of missed)
      console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}`);
    return budget ? 1 : 2;
  }
}

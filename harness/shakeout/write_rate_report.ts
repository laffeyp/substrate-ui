// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal } from "../../web/vocabulary/signals.gen";
import { windowRecords, fileServiceRecords } from "../library/trace_reading";
import type { Launch } from "../library/launch";
import type { Network, Tracked } from "../library/request_tracker";

export interface Storm {
  tStart: number;
  tEnd: number;
  peakWaiting: number;
  atQuarter: number;
}

const get = (path: RegExp) => (entry: Tracked) => entry.method === "GET" && path.test(entry.path);
const FAMILIES: [string, (entry: Tracked) => boolean][] = [
  ["/files (tree folder reads)", get(/\/files\?dir=/)],
  ["/diff (the tree's, whole workspace)", get(/\/diff$/)],
  ["/diff?path= (the open file's)", get(/\/diff\?path=/)],
  ["/file (the open file's read)", get(/\/file\?path=/)],
  ["/search", (entry) => entry.method === "POST" && /\/search$/.test(entry.path)],
];

/** Requests per second by route family while the writes ran, and the total per write. Only the
 *  writing session's requests count: the second pane's file read is the same family and is not
 *  the editor's. */
export function rates(net: Network, writes: number, writer: string, storm: Storm): number {
  const seconds = (storm.tEnd - storm.tStart) / 1000;
  const mine = (entry: Tracked) =>
    entry.win === 1 && entry.path.includes(encodeURIComponent(writer));
  const inStorm = net.tracked.filter(
    (entry) => mine(entry) && entry.t0 >= storm.tStart && entry.t0 <= storm.tEnd,
  );
  const perSecond = (count: number) => (count / seconds).toFixed(2);
  const perWrite = (count: number) => (count / writes).toFixed(2);
  console.log(
    `write_rate: ${writes} writes in ${seconds.toFixed(1)} s ` +
      `(${(writes / seconds).toFixed(1)} per second); ` +
      "editor requests by route family while they ran:",
  );
  let total = 0;
  for (const [name, match] of FAMILIES) {
    const hits = inStorm.filter(match);
    total += hits.length;
    const slowest = hits.reduce(
      (worst, entry) => Math.max(worst, (entry.tResponse ?? Date.now()) - entry.t0),
      0,
    );
    console.log(
      `  ${name}: ${hits.length} requests, ${perSecond(hits.length)} per second, ` +
        `${perWrite(hits.length)} per write, slowest answered in ${slowest} ms`,
    );
  }
  console.log(
    `  total: ${total} requests, ${perSecond(total)} per second, ${perWrite(total)} per write; ` +
      `peak ${storm.peakWaiting} request(s) sent and not answered at once`,
  );
  // The controller's own re-reads on the same writes (inventory row C11: one /tasks per bash
  // ToolResult, no in-flight guard); not the editor's, so not in the total.
  const tasks = inStorm.filter(get(/\/tasks$/));
  console.log(
    "  beside it, not the editor's: /tasks (the controller, one per bash result): " +
      `${tasks.length} requests, ${perSecond(tasks.length)} per second, ` +
      `${perWrite(tasks.length)} per write`,
  );
  return total;
}

/** The file service's tags and the window's, after the app has closed. The service host's tags
 *  are written by main (`main.jsonl`), the daemon's own in `server.jsonl`: both are read. */
export function printTrace(launch: Launch): void {
  const records = windowRecords(launch);
  const count = (tag: Signal) => records.filter((record) => record.name === String(tag)).length;
  const served = fileServiceRecords(launch, [
    Signal.FILES_LISTED,
    Signal.FILE_READ,
    Signal.FILES_SEARCHED,
  ]).map((record) => record.name);
  const servedCount = (tag: Signal) => served.filter((name) => name === String(tag)).length;
  console.log(
    `write_rate: trace — STREAM_ATTACHED ${count(Signal.STREAM_ATTACHED)}; ` +
      `EDITOR_SEARCH_QUERIED ${count(Signal.EDITOR_SEARCH_QUERIED)}; ` +
      `FILES_LISTED ${servedCount(Signal.FILES_LISTED)}, ` +
      `FILE_READ ${servedCount(Signal.FILE_READ)}, ` +
      `FILES_SEARCHED ${servedCount(Signal.FILES_SEARCHED)}`,
  );
}

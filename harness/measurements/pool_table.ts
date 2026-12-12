// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// pool_table.ts — prints the table of sprint 675 from a folder of pool measurements.
//
// Usage: npx tsx harness/measurements/pool_table.ts <folder>
// The folder holds one subfolder per gate run. A gate run was started with
// SUBSTRATE_POOL_STATS_DIR=<folder>/<label>; each window host wrote `host-<pid>.json` there
// (electron/window_host/requests.ts `PoolStats`) and the daemon relay wrote `daemon.json`
// (harness/shakeout/lib/window_load.ts `watchDaemon`). One row per host per run, hosts in the order
// they started (window 1 first), then the run's peaks at the daemon's socket, then per column the
// largest value over all runs.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { PoolStats } from "../../electron/window_host/requests";

interface DaemonPeaks {
  connections: number;
  requests: number;
  connectionsTotal: number;
  requestsTotal: number;
}

const folder = process.argv[2];
if (!folder || !existsSync(folder)) {
  console.error("usage: npx tsx harness/measurements/pool_table.ts <folder>");
  process.exit(2);
}

const fmt = (value: number | null): string =>
  value === null ? "-" : value < 10 ? value.toFixed(2) : value.toFixed(1);
const columns = [
  "run",
  "host",
  "short peak",
  "short wait p50",
  "p99",
  "max (ms)",
  "held peak",
  "streams peak",
  "refused",
  "retries",
  "resets",
  "short sockets peak",
];
const rows: string[][] = [];
const maxima = {
  short: 0,
  held: 0,
  streams: 0,
  wait: 0,
  refused: 0,
  retries: 0,
  connections: 0,
  requests: 0,
  sockets: 0,
};
const runs = readdirSync(folder, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const daemonLines: string[] = [];
for (const run of runs) {
  const dir = join(folder, run);
  const hosts = readdirSync(dir)
    .filter((name) => name.startsWith("host-") && name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as PoolStats)
    .sort((a, b) => a.startedAt - b.startedAt);
  hosts.forEach((host, index) => {
    rows.push([
      run,
      `w${index + 1} (${host.pid})`,
      String(host.short.peakInFlight),
      fmt(host.short.queueWaitMs.p50),
      fmt(host.short.queueWaitMs.p99),
      fmt(host.short.queueWaitMs.max),
      String(host.held.peakInFlight),
      String(host.streams.peakOpen),
      String(host.refusedConnects),
      String(host.retries),
      String(host.resetRetries),
      String(host.short.peakSockets),
    ]);
    maxima.short = Math.max(maxima.short, host.short.peakInFlight);
    maxima.held = Math.max(maxima.held, host.held.peakInFlight);
    maxima.streams = Math.max(maxima.streams, host.streams.peakOpen);
    maxima.wait = Math.max(maxima.wait, host.short.queueWaitMs.max, host.held.queueWaitMs.max);
    maxima.refused = Math.max(maxima.refused, host.refusedConnects);
    maxima.retries = Math.max(maxima.retries, host.retries);
    maxima.sockets = Math.max(maxima.sockets, host.short.peakSockets);
  });
  const daemonFile = join(dir, "daemon.json");
  if (existsSync(daemonFile)) {
    const peaks = JSON.parse(readFileSync(daemonFile, "utf8")) as DaemonPeaks;
    daemonLines.push(
      `${run}: ${hosts.length} window host(s); at the daemon's socket peak ${peaks.connections} connections and ${peaks.requests} requests open at once (${peaks.connectionsTotal} connections, ${peaks.requestsTotal} requests in all)`,
    );
    maxima.connections = Math.max(maxima.connections, peaks.connections);
    maxima.requests = Math.max(maxima.requests, peaks.requests);
  } else daemonLines.push(`${run}: ${hosts.length} window host(s); no daemon.json`);
}
const widths = columns.map((name, at) =>
  Math.max(name.length, ...rows.map((row) => row[at].length)),
);
const line = (cells: string[]): string =>
  `| ${cells.map((cell, at) => cell.padEnd(widths[at])).join(" | ")} |`;
console.log(line(columns));
console.log(`|${widths.map((width) => "-".repeat(width + 2)).join("|")}|`);
for (const row of rows) console.log(line(row));
console.log("");
for (const text of daemonLines) console.log(text);
console.log("");
console.log(
  `largest over all runs and hosts: short in flight ${maxima.short}, short sockets held ${maxima.sockets}, held in flight ${maxima.held}, streams open ${maxima.streams}, longest queue wait ${fmt(maxima.wait)} ms, refused connects ${maxima.refused}, retries ${maxima.retries}; daemon connections ${maxima.connections}, daemon requests open ${maxima.requests}`,
);

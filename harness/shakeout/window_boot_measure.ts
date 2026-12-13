// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { ElectronApplication, Page } from "playwright";
import { Signal } from "../../web/vocabulary/signals.gen";
import type { Launch } from "../library/launch";
import { wallsOf } from "../library/trace_reading";
import { chromiumConnections } from "../library/process_lookup";
import { isTurnPost, type Network } from "../library/request_tracker";
import { sleep } from "../library/step_verdicts";

/** From WINDOW_OPENED (or the reload call) to WINDOW_BOOTED, and to the four boot loaders settled.
 */
export const BOOT_BOUND = 5_000;
/** How long after the bound the files are read for a record that was written late; the times judged
 * are the records'. */
const BOOT_GRACE = 1_000;
/** The requests web/reveal.ts makes at boot (`loadDriverRoster`, `loadLiveSessions`,
 * `loadRecentWorkspaces`, `loadBundleRoster`). */
const BOOT_LOADERS = ["/api/models", "/api/session", "/api/workspaces", "/api/bundles"];

export interface BootProbe {
  net: Network;
  port: () => string;
  streamLine: () => string;
}

export interface BootWindow {
  no: number;
  /** The BrowserWindow id main gave it: the number in the window's trace file name. */
  id: number;
  /** The page Playwright reports for the window. A window whose page is held in the connection
   *  queue has none yet: Playwright reports a window once its document is loaded, so a starved
   *  window is known by main's trace alone. */
  page: Page | null;
  /** What main says of a window whose boot missed: its page still loading, and the connections the
   * daemon holds then. */
  note: string;
}

export const bootedWalls = (launch: Launch, host: BootWindow) =>
  wallsOf(launch, `window-${host.id}.jsonl`, Signal.WINDOW_BOOTED);

/** The signal the controller writes when each boot loader's answer is handled
 *  (web/controller/run_controller.ts `loadDriverRoster`, `loadLiveSessions`,
 *  `loadRecentWorkspaces`, `loadBundleRoster`). */
const LOADER_SIGNAL: Record<string, Signal> = {
  "/api/models": Signal.DRIVER_ROSTER_LOADED,
  "/api/session": Signal.SESSIONS_LOADED,
  "/api/workspaces": Signal.WORKSPACES_LOADED,
  "/api/bundles": Signal.BUNDLE_ROSTER_LOADED,
};

/** The boot loaders the window has finished since `ref`, by path, as the time each was answered, in
 *  ms since the epoch: the earliest of the page's resource timing (a request the page itself sent),
 *  the client boundary (the tracker, when it was in place before the loader ran) and the
 *  controller's signal for it in the window's trace. Each loader runs once per document, so the
 *  first reading at or after `ref` is the document's. */
async function loadersDone(
  probe: BootProbe,
  launch: Launch,
  host: BootWindow,
  ref: number,
): Promise<Map<string, number>> {
  const done = new Map<string, number>();
  const note = (path: string, at: number) => {
    if (at >= ref && at < (done.get(path) ?? Infinity)) done.set(path, at);
  };
  for (const entry of await resourceEnds(host.page)) note(entry.path, entry.end);
  for (const entry of probe.net.tracked) {
    if (
      entry.win === host.no &&
      entry.via !== "network" &&
      entry.method === "GET" &&
      BOOT_LOADERS.includes(entry.path) &&
      entry.tResponse !== null
    )
      note(entry.path, entry.tResponse);
  }
  for (const path of BOOT_LOADERS) {
    for (const wall of wallsOf(launch, `window-${host.id}.jsonl`, LOADER_SIGNAL[path]))
      note(path, wall);
  }
  return done;
}

/** The boot loaders' paths the page's own resource timing holds, each with the end of its response.
 */
async function resourceEnds(page: Page | null): Promise<{ path: string; end: number }[]> {
  if (!page) return [];
  const entries = await page
    .evaluate(() =>
      (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).map((entry) => ({
        name: entry.name,
        end: performance.timeOrigin + entry.responseEnd,
      })),
    )
    .catch(() => []);
  return entries
    .map((entry) => ({ path: new URL(entry.name).pathname, end: entry.end }))
    .filter((entry) => BOOT_LOADERS.includes(entry.path));
}

interface BootRead {
  bootedMs: number | null;
  loadersMs: number | null;
  each: string;
  missing: string[];
}

/** One look at a boot: the `nth` WINDOW_BOOTED record of the window's file and the four boot
 * loaders, as ms after `ref`. */
async function readBoot(
  probe: BootProbe,
  launch: Launch,
  host: BootWindow,
  ref: number,
  nth: number,
): Promise<BootRead> {
  const booted = bootedWalls(launch, host)[nth];
  const done = await loadersDone(probe, launch, host, ref);
  const bootedMs = booted === undefined ? null : Math.round(booted - ref);
  const loadersMs =
    done.size === BOOT_LOADERS.length ? Math.round(Math.max(...done.values()) - ref) : null;
  const each = BOOT_LOADERS.map(
    (path) =>
      `${path} ${done.has(path) ? `${Math.round((done.get(path) as number) - ref)} ms` : "not settled"}`,
  ).join(", ");
  const missing = [
    ...(bootedMs === null ? ["WINDOW_BOOTED not recorded"] : []),
    ...BOOT_LOADERS.filter((path) => !done.has(path)).map((path) => `${path} not settled`),
  ];
  return { bootedMs, loadersMs, each, missing };
}

/** The boot's misses: a record or a loader absent, or later than BOOT_BOUND. */
function bootMisses(read: BootRead): string[] {
  const late = [];
  if (read.bootedMs !== null && read.bootedMs > BOOT_BOUND)
    late.push(`WINDOW_BOOTED ${read.bootedMs} ms`);
  if (read.loadersMs !== null && read.loadersMs > BOOT_BOUND)
    late.push(`boot loaders ${read.loadersMs} ms`);
  return [...read.missing, ...late];
}

/** One boot, measured from `ref` (ms since the epoch): the `nth` WINDOW_BOOTED record of the
 *  window's file, and the four boot loaders. Both must be at most BOOT_BOUND after `ref`; a miss
 *  names which, and the window's requests still without a response. */
export async function measureBoot(
  probe: BootProbe,
  app: ElectronApplication,
  launch: Launch,
  host: BootWindow,
  what: string,
  ref: number,
  nth: number,
  shot: string,
): Promise<void> {
  let read = await readBoot(probe, launch, host, ref, nth);
  while (read.missing.length > 0 && Date.now() <= ref + BOOT_BOUND + BOOT_GRACE) {
    await sleep(100);
    read = await readBoot(probe, launch, host, ref, nth);
  }
  console.log(
    `four_windows_load: ${what}: WINDOW_BOOTED ${read.bootedMs === null ? "not recorded" : `${read.bootedMs} ms`}; boot loaders settled ${read.loadersMs === null ? "no" : `${read.loadersMs} ms`} (${read.each}); bound ${BOOT_BOUND} ms; streams open then: ${probe.streamLine()}`,
  );
  await host.page?.screenshot({ path: shot, timeout: 5_000 }).catch(() => undefined);
  const misses = bootMisses(read);
  if (misses.length > 0) {
    throw new Error(await bootMissMessage(probe, app, host, what, ref, misses));
  }
}

/** What a missed boot says: which parts, the window's requests without a response, and what main
 *  and the operating system show of the connections. A window whose page never loaded is known by
 *  main alone, and its note is kept for the report. */
async function bootMissMessage(
  probe: BootProbe,
  app: ElectronApplication,
  host: BootWindow,
  what: string,
  ref: number,
  misses: string[],
): Promise<string> {
  const waiting = probe.net
    .pendingNow(host.no)
    .filter((entry) => !isTurnPost(entry))
    .map(
      (entry) =>
        `${entry.method} ${entry.path} (${entry.type}) pending ${Date.now() - entry.t0} ms`,
    );
  const state = await app
    .evaluate(({ BrowserWindow }, id) => {
      const win = BrowserWindow.fromId(id);
      return win ? { loading: win.webContents.isLoading() } : null;
    }, host.id)
    .catch(() => null);
  host.note = host.page
    ? ""
    : `not loaded after ${Date.now() - ref} ms: webContents.isLoading() ${String(state?.loading)}, Playwright reports no page for it, Chromium holds ${chromiumConnections(probe.port())} connections to the daemon, ${probe.net.streamsOpen().length} streams and ${probe.net.heldTurns().length} held turn POSTs are open in the other windows`;
  const own = host.page
    ? `${waiting.length} request(s) of the window still without a response${waiting.length ? `: ${waiting.join("; ")}` : ""}`
    : "no page reported for the window, so its own document is not loaded";
  return `${what}: ${misses.join("; ")} within ${BOOT_BOUND} ms; ${own}; Chromium connections to the daemon ${chromiumConnections(probe.port())}`;
}

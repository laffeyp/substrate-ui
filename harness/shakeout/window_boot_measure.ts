// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { ElectronApplication, Page } from "playwright";
import { Signal } from "../../src/renderer/vocabulary/signals.gen";
import type { Launch } from "../library/launch";
import { wallsOf } from "../library/trace_reading";
import { chromiumConnections } from "../library/process_lookup";
import { isTurnPost, type Network } from "../library/request_tracker";
import { sleep } from "../library/step_verdicts";

export const BOOT_BOUND = 5_000;
const BOOT_GRACE = 1_000;
const BOOT_LOADERS = ["/api/models", "/api/session", "/api/workspaces", "/api/bundles"];

export interface BootProbe {
  net: Network;
  port: () => string;
  streamLine: () => string;
}

export interface BootWindow {
  no: number;
  id: number;
  page: Page | null;
  note: string;
}

export const bootedWalls = (launch: Launch, host: BootWindow) =>
  wallsOf(launch, `window-${host.id}.jsonl`, Signal.WINDOW_BOOTED);

const LOADER_SIGNAL: Record<string, Signal> = {
  "/api/models": Signal.DRIVER_ROSTER_LOADED,
  "/api/session": Signal.SESSIONS_LOADED,
  "/api/workspaces": Signal.WORKSPACES_LOADED,
  "/api/bundles": Signal.BUNDLE_ROSTER_LOADED,
};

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

function bootMisses(read: BootRead): string[] {
  const late = [];
  if (read.bootedMs !== null && read.bootedMs > BOOT_BOUND)
    late.push(`WINDOW_BOOTED ${read.bootedMs} ms`);
  if (read.loadersMs !== null && read.loadersMs > BOOT_BOUND)
    late.push(`boot loaders ${read.loadersMs} ms`);
  return [...read.missing, ...late];
}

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

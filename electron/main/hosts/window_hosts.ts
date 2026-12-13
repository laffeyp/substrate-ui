// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as path from "node:path";
import { Signal, WindowHostStartedReason, WindowHostStoppedReason } from "../../signals.gen";
import { distMain } from "../install_identity";
import { log } from "../log_file";
import { traceEmit } from "../trace/trace";
import { forkHost, hostsGone, type HostProcess } from "./host_process";
import { noteHostReport } from "./held_requests";

// Sprint 677 (connection refactor, stage 3): one window host per window. A utility process main
// forks when it creates the window and kills when the window closes (design paper r5, "Two kinds of
// host process"). The window does not talk to it yet: cards 679 and 681 give each pane a port to
// it. It inherits the environment the daemon's child gets (`process.env` and STORE_ENV), so a host
// that reaches the daemon's store later reads the same one. `serviceName` carries the window's id,
// so `ps`, `app.getAppMetrics` and `child-process-gone` name the window a host belongs to.
const windowHostEntry = () => path.join(distMain(), "window_host", "main.js");
/** How long quit, and the backend-died path, wait for the hosts' exits before going on without
 * them. */
export const WINDOW_HOST_EXIT_WAIT_MS = 5_000;
export type WindowHost = HostProcess<WindowHostStoppedReason>;
export type WindowHostWiring = {
  storeEnvironment: Record<string, string>;
  onEnded: (windowId: number, host: WindowHost) => void;
  windowOpen: (windowId: number) => boolean;
};
const windowHosts = new Map<number, WindowHost>();
/** Every host that has not yet exited, a host main stopped included: quit waits for these. */
const liveWindowHosts = new Set<WindowHost>();

export const windowHostOf = (windowId: number): WindowHost | undefined => windowHosts.get(windowId);

export const windowHostIds = (): number[] => [...windowHosts.keys()];

export const liveWindowHostCount = (): number => liveWindowHosts.size;

export function forkWindowHost(
  windowId: number,
  reason: WindowHostStartedReason,
  wiring: WindowHostWiring,
) {
  const host = forkHost<WindowHostStoppedReason>({
    entry: windowHostEntry(),
    serviceName: "window-host-" + windowId,
    environment: { ...process.env, ...wiring.storeEnvironment },
    onSpawned: (pid) =>
      traceEmit(Signal.WINDOW_HOST_STARTED, { window_id: windowId, pid, reason }, windowId),
    onExit: (ended, code) => {
      liveWindowHosts.delete(ended);
      if (windowHosts.get(windowId) === ended) windowHosts.delete(windowId);
      // A host that never spawned has no pid and no WINDOW_HOST_STARTED to pair with.
      if (ended.pid !== null) {
        // main's own stop names its cause; a host that ends on its own is `exited` on code 0, else
        // `crashed`.
        const why =
          ended.stopReason ??
          (code === 0 ? WindowHostStoppedReason.EXITED : WindowHostStoppedReason.CRASHED);
        traceEmit(
          Signal.WINDOW_HOST_STOPPED,
          { window_id: windowId, pid: ended.pid, reason: why },
          windowId,
        );
      }
      wiring.onEnded(windowId, ended);
    },
    onError: (type, location) =>
      log("window host " + windowId + " error: " + type + " at " + location),
    onMessage: (ended, message) =>
      noteHostReport(windowId, ended, message, wiring.windowOpen(windowId)),
  });
  windowHosts.set(windowId, host);
  liveWindowHosts.add(host);
}

/** How long main waits for a host's report of what it held before it kills the host without one. */
const WINDOW_HOST_RELEASE_WAIT_MS = 1_000;

/** Ends one window's host, naming why. A host already stopping keeps its first reason. Sprint 697:
 *  main asks the host to release what it holds first (`release`); the host aborts each request and
 *  stream and answers `held_at_stop` with what it ended, main writes REQUEST_CANCELLED
 *  (window_closed) for each, then kills the process. A host that has not spawned, or does not
 *  answer in WINDOW_HOST_RELEASE_WAIT_MS, is killed without a report. */
export function stopWindowHost(windowId: number, reason: WindowHostStoppedReason) {
  const host = windowHosts.get(windowId);
  if (!host || host.stopReason !== null) return;
  host.stopReason = reason;
  if (host.pid === null) {
    host.proc.kill();
    return;
  }
  host.proc.postMessage({ type: "release" });
  setTimeout(() => {
    host.proc.kill();
  }, WINDOW_HOST_RELEASE_WAIT_MS).unref();
}

/** Resolves once every live host has exited, or after `timeoutMs`. */
export const windowHostsGone = (timeoutMs: number) => hostsGone(liveWindowHosts, timeoutMs);

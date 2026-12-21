// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as path from "node:path";
import { Signal, WindowHostStartedReason, WindowHostStoppedReason } from "../../shared/signals.gen";
import { distMain } from "../install_identity";
import { log } from "../log_file";
import { traceEmit } from "../trace/trace";
import { forkHost, hostsGone, type HostProcess } from "./host_process";
import { noteHostReport } from "./held_requests";

const windowHostEntry = () => path.join(distMain(), "window_host", "main.js");
export const WINDOW_HOST_EXIT_WAIT_MS = 5_000;
export type WindowHost = HostProcess<WindowHostStoppedReason>;
export type WindowHostWiring = {
  storeEnvironment: Record<string, string>;
  onEnded: (windowId: number, host: WindowHost) => void;
  windowOpen: (windowId: number) => boolean;
};
const windowHosts = new Map<number, WindowHost>();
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
      if (ended.pid !== null) {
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

const WINDOW_HOST_RELEASE_WAIT_MS = 1_000;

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

export const windowHostsGone = (timeoutMs: number) => hostsGone(liveWindowHosts, timeoutMs);

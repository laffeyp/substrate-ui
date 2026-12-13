// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as path from "node:path";
import { ServiceHostStartedReason, ServiceHostStoppedReason, Signal } from "../../signals.gen";
import { distMain } from "../install_identity";
import { log } from "../log_file";
import { traceEmit } from "../trace/trace";
import { forkHost, hostsGone, type HostProcess } from "./host_process";

// Sprint 678 (stage 3): the one service host. A utility process main forks once when the app is
// ready, before the first window, and ends at quit after the window hosts (design paper r5, "Two
// kinds of host process"). Nothing moves into it yet; later cards give it the files, ptys,
// discovery, liveness and trace. It inherits the same environment the window hosts get.
// `serviceName` is distinct from the window hosts', so `child-process-gone` names the service host.
const serviceHostEntry = () => path.join(distMain(), "service_host", "main.js");
export type ServiceHost = HostProcess<ServiceHostStoppedReason>;
export type ServiceHostWiring = {
  storeEnvironment: Record<string, string>;
  onEnded: (host: ServiceHost) => void;
  onReport: (message: unknown) => void;
};
/** The service host until it exits; quit waits for it. */
let serviceHost: ServiceHost | null = null;

export const currentServiceHost = (): ServiceHost | null => serviceHost;

export function forkServiceHost(reason: ServiceHostStartedReason, wiring: ServiceHostWiring) {
  const host = forkHost<ServiceHostStoppedReason>({
    entry: serviceHostEntry(),
    serviceName: "service-host",
    environment: { ...process.env, ...wiring.storeEnvironment },
    onSpawned: (pid) => traceEmit(Signal.SERVICE_HOST_STARTED, { pid, reason }),
    onExit: (ended, code) => {
      if (serviceHost === ended) serviceHost = null;
      // A host that never spawned has no pid and no SERVICE_HOST_STARTED to pair with.
      if (ended.pid !== null) {
        // main's own stop names its cause; a host that ends on its own is `exited` on code 0, else
        // `crashed`.
        const why =
          ended.stopReason ??
          (code === 0 ? ServiceHostStoppedReason.EXITED : ServiceHostStoppedReason.CRASHED);
        traceEmit(Signal.SERVICE_HOST_STOPPED, { pid: ended.pid, reason: why });
      }
      wiring.onEnded(ended);
    },
    onError: (type, location) => log("service host error: " + type + " at " + location),
    onMessage: (_ended, message) => wiring.onReport(message),
  });
  serviceHost = host;
}

/** Ends the service host, naming why. A host already stopping keeps its first reason. */
export function stopServiceHost(reason: ServiceHostStoppedReason) {
  if (!serviceHost || serviceHost.stopReason !== null) return;
  serviceHost.stopReason = reason;
  serviceHost.proc.kill();
}

/** Resolves once the service host has exited, or after `timeoutMs`. */
export const serviceHostGone = (timeoutMs: number) =>
  hostsGone(serviceHost ? [serviceHost] : [], timeoutMs);

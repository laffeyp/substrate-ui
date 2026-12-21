// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as path from "node:path";
import {
  ServiceHostStartedReason,
  ServiceHostStoppedReason,
  Signal,
} from "../../shared/signals.gen";
import { distMain } from "../install_identity";
import { log } from "../log_file";
import { traceEmit } from "../trace/trace";
import { forkHost, hostsGone, type HostProcess } from "./host_process";

const serviceHostEntry = () => path.join(distMain(), "service_host", "main.js");
export type ServiceHost = HostProcess<ServiceHostStoppedReason>;
export type ServiceHostWiring = {
  storeEnvironment: Record<string, string>;
  onEnded: (host: ServiceHost) => void;
  onReport: (message: unknown) => void;
};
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
      if (ended.pid !== null) {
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

export function stopServiceHost(reason: ServiceHostStoppedReason) {
  if (!serviceHost || serviceHost.stopReason !== null) return;
  serviceHost.stopReason = reason;
  serviceHost.proc.kill();
}

export const serviceHostGone = (timeoutMs: number) =>
  hostsGone(serviceHost ? [serviceHost] : [], timeoutMs);

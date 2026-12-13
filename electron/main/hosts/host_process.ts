// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { utilityProcess } from "electron";

export type HostProcess<Reason extends string> = {
  proc: Electron.UtilityProcess;
  pid: number | null;
  stopReason: Reason | null;
  exited: Promise<void>;
  onSpawn: Array<() => void>;
};

export type HostWiring<Reason extends string> = {
  entry: string;
  serviceName: string;
  environment: NodeJS.ProcessEnv;
  onSpawned: (pid: number) => void;
  onExit: (host: HostProcess<Reason>, code: number) => void;
  onError: (type: string, location: string) => void;
  onMessage: (host: HostProcess<Reason>, message: unknown) => void;
};

export function forkHost<Reason extends string>(wiring: HostWiring<Reason>): HostProcess<Reason> {
  const proc = utilityProcess.fork(wiring.entry, [], {
    serviceName: wiring.serviceName,
    env: wiring.environment,
  });
  const host: HostProcess<Reason> = {
    proc,
    pid: null,
    stopReason: null,
    exited: Promise.resolve(),
    onSpawn: [],
  };
  host.exited = new Promise<void>((resolve) => {
    proc.once("exit", (code) => {
      host.onSpawn.length = 0;
      wiring.onExit(host, code);
      resolve();
    });
  });
  proc.on("spawn", () => {
    if (typeof proc.pid !== "number") return;
    host.pid = proc.pid;
    wiring.onSpawned(proc.pid);
    for (const post of host.onSpawn.splice(0)) post();
  });
  proc.on("error", wiring.onError);
  proc.on("message", (message: unknown) => wiring.onMessage(host, message));
  return host;
}

/** Resolves once every host has exited, or after `timeoutMs`. */
export function hostsGone(hosts: Iterable<{ exited: Promise<void> }>, timeoutMs: number) {
  const pending = [...hosts].map((host) => host.exited);
  if (pending.length === 0) return Promise.resolve();
  return Promise.race([
    Promise.all(pending).then(() => undefined),
    new Promise<void>((resume) => setTimeout(resume, timeoutMs)),
  ]);
}

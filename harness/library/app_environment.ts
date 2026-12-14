// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The environment a gate hands the app or the daemon: the caller's, less the four settings that
// would point the daemon away from the state folder the gate made for it.

const DAEMON_SETTINGS = [
  "SUBSTRATE_DAEMON_SOCK",
  "SUBSTRATE_DAEMON_PORT",
  "SUBSTRATE_DAEMON_HOST",
  "SUBSTRATE_TRACE_DIR",
];

export function withoutDaemonSettings(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const kept = { ...source };
  DAEMON_SETTINGS.forEach((name) => delete kept[name]);
  return kept;
}

export function testAppEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...withoutDaemonSettings(source),
    SUBSTRATE_GATE_ISOLATE: source.SUBSTRATE_TEST_DESKTOP === "1" ? "0" : "1",
  };
}

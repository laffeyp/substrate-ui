// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { launchArgs } from "./launch";

const SETTINGS = [
  "SUBSTRATE_DAEMON_SOCK",
  "SUBSTRATE_DAEMON_PORT",
  "SUBSTRATE_DAEMON_HOST",
  "SUBSTRATE_TRACE_DIR",
];

void test("a launch leaves out the daemon settings of the caller's environment and keeps its own state folder", () => {
  const before = SETTINGS.map((name) => process.env[name]);
  SETTINGS.forEach((name) => (process.env[name] = "/elsewhere/" + name));
  try {
    const launch = launchArgs();
    assert.equal(launch.options.env.SUBSTRATE_HOME, launch.state);
    SETTINGS.forEach((name) => assert.equal(launch.options.env[name], undefined, name));
    launch.cleanup();
  } finally {
    SETTINGS.forEach((name, at) => {
      if (before[at] === undefined) delete process.env[name];
      else process.env[name] = before[at];
    });
  }
});

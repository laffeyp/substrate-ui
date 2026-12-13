// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { join } from "node:path";
import { test } from "node:test";
import { launchArgs } from "./launch";

void test("a launch keeps its daemon socket in its own state folder whatever the caller's environment names", () => {
  const before = process.env.SUBSTRATE_DAEMON_SOCK;
  process.env.SUBSTRATE_DAEMON_SOCK = "/elsewhere/daemon.sock";
  try {
    const launch = launchArgs();
    assert.equal(launch.options.env.SUBSTRATE_HOME, launch.state);
    assert.equal(launch.options.env.SUBSTRATE_DAEMON_SOCK, join(launch.state, "daemon.sock"));
    launch.cleanup();
  } finally {
    if (before === undefined) delete process.env.SUBSTRATE_DAEMON_SOCK;
    else process.env.SUBSTRATE_DAEMON_SOCK = before;
  }
});

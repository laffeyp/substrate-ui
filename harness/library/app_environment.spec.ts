// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { withoutDaemonSettings } from "./app_environment";

void test("the four daemon settings are dropped and every other variable stays", () => {
  const source = {
    SUBSTRATE_DAEMON_SOCK: "a",
    SUBSTRATE_DAEMON_PORT: "1",
    SUBSTRATE_DAEMON_HOST: "h",
    SUBSTRATE_TRACE_DIR: "t",
    SUBSTRATE_HOME: "home",
    PATH: "/usr/bin",
  };
  assert.deepEqual(withoutDaemonSettings(source), { SUBSTRATE_HOME: "home", PATH: "/usr/bin" });
  assert.equal(source.SUBSTRATE_DAEMON_SOCK, "a");
});

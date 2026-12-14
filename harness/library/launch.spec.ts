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

void test("test windows are isolated by default, monitoring preserves isolation, desktop mode opts out", () => {
  const savedDesktop = process.env.SUBSTRATE_TEST_DESKTOP;
  const savedShow = process.env.SUBSTRATE_TEST_SHOW_WINDOWS;
  try {
    for (const [desktop, show, isolated] of [
      ["0", "0", "1"],
      ["0", "1", "1"],
      ["1", "1", "0"],
    ]) {
      process.env.SUBSTRATE_TEST_DESKTOP = desktop;
      process.env.SUBSTRATE_TEST_SHOW_WINDOWS = show;
      const launch = launchArgs();
      assert.equal(launch.options.env.SUBSTRATE_GATE_ISOLATE, isolated);
      assert.equal(launch.options.env.SUBSTRATE_TEST_SHOW_WINDOWS, show);
      launch.cleanup();
    }
  } finally {
    if (savedDesktop === undefined) delete process.env.SUBSTRATE_TEST_DESKTOP;
    else process.env.SUBSTRATE_TEST_DESKTOP = savedDesktop;
    if (savedShow === undefined) delete process.env.SUBSTRATE_TEST_SHOW_WINDOWS;
    else process.env.SUBSTRATE_TEST_SHOW_WINDOWS = savedShow;
  }
});

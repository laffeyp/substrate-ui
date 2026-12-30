// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The session-start line says why a session has no tools, when its record says so.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import type { PaneView } from "../../../controller";
import { startLine } from "../TranscriptView";

const opened = { driver: "stand-in", sessionId: "s_one", workspacePath: null };

void test("a session whose tools were withheld says why", () => {
  const line = startLine({ ...opened, toolsWithheld: "stand-in declares no tools" } as PaneView);
  assert.ok(line?.endsWith("; no tools: stand-in declares no tools"), String(line));
});

void test("a session with its tools says nothing about them", () => {
  const line = startLine({ ...opened, toolsWithheld: null } as PaneView);
  assert.strictEqual(line, "session started with stand-in at a per-session sandbox");
});

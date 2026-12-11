// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { join } from "node:path";
import { _electron as electron } from "playwright";
import type { Launch } from "./launch";
import { buildToolScript, writeSessionFile } from "./long_session_fixture";
import { waitForApp, waitForExpression } from "./window_reading";
import { daemonOf } from "./daemon_client";
import { sleep } from "../shakeout/lib/window_load";

export async function buildLongRecord(launch: Launch, turns: number): Promise<string> {
  const file = join(launch.state, "long-session.jsonl");
  writeSessionFile(file, turns);
  const { workspace, script } = buildToolScript(launch.state);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let sessionId = "";
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    const daemon = daemonOf(win);
    const made = await daemon.post("/api/session", { driver: "deterministic", workspace, make_repository: false, continue_from: { tool: "claude_code", path: file }, driver_params: { script } });
    sessionId = made.session_id as string;
    await win.evaluate(`(function () { var vm = window.__vm; return (vm.get(1) || vm.spawn(1)).attachExisting(${JSON.stringify(sessionId)}); })()`);
    await waitForExpression(win, `window.__vm.get(1).snapshot().sessionId === ${JSON.stringify(sessionId)}`, { timeout: 30_000 });
    void daemon.post(`/api/session/${sessionId}/turn`, { text: "run the script" }).catch(() => undefined);
    const deadline = Date.now() + 300_000;
    for (;;) {
      await sleep(2000);
      const body = await daemon.json<{ status?: string }>(`/api/session/${sessionId}`).catch(() => null);
      if (body?.status === "parked" || body?.status === "ended") break;
      if (Date.now() > deadline) throw new Error("the build turn did not park in 300 s");
    }
  } finally {
    await app.close().catch(() => undefined);
  }
  return sessionId;
}

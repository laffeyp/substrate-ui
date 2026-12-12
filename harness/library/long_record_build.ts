// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron } from "playwright";
import type { Launch } from "./launch";
import { buildToolScript, writeSessionFile } from "./long_session_fixture";
import { waitForApp, waitForExpression } from "./window_reading";
import { daemonOf } from "./daemon_client";
import { forEachJsonlLine } from "./trace_reading";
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
    const made = await daemon.post("/api/session", {
      driver: "deterministic",
      workspace,
      make_repository: false,
      continue_from: { tool: "claude_code", path: file },
      driver_params: { script },
    });
    sessionId = made.session_id as string;
    await win.evaluate(
      `(function () { var vm = window.__vm; return (vm.get(1) || vm.spawn(1)).attachExisting(${JSON.stringify(sessionId)}); })()`,
    );
    await waitForExpression(
      win,
      `window.__vm.get(1).snapshot().sessionId === ${JSON.stringify(sessionId)}`,
      { timeout: 30_000 },
    );
    void daemon
      .post(`/api/session/${sessionId}/turn`, { text: "run the script" })
      .catch(() => undefined);
    const deadline = Date.now() + 300_000;
    for (;;) {
      await sleep(2000);
      const body = await daemon
        .json<{ status?: string }>(`/api/session/${sessionId}`)
        .catch(() => null);
      if (body?.status === "parked" || body?.status === "ended") break;
      if (Date.now() > deadline) throw new Error("the build turn did not park in 300 s");
    }
  } finally {
    await app.close().catch(() => undefined);
  }
  return sessionId;
}

export interface LongRecord {
  dir: string;
  sessionId: string;
  envelopes: number;
  hotLines: number;
  lastSeq: number;
  chunks: number;
  segmentMb: number;
}

/** The built record's session id and size, read from its hot segment. */
export function describeRecord(dir: string): LongRecord {
  const sessions = join(dir, "sessions");
  const sessionId = readdirSync(sessions).find((d) => d.startsWith("s_")) as string;
  const record = join(sessions, sessionId, "record");
  const manifest = JSON.parse(readFileSync(join(record, "manifest.json"), "utf8")) as {
    hot_segment: string;
  };
  let envelopes = 0;
  let chunks = 0;
  let lastSeq = -1;
  let bytes = 0;
  forEachJsonlLine(join(record, manifest.hot_segment), (line) => {
    envelopes++;
    bytes += line.length + 1;
    const envelope = JSON.parse(line) as { kind?: string; seq?: number };
    if (envelope.kind === "ToolProgress") chunks++;
    if (typeof envelope.seq === "number" && envelope.seq > lastSeq) lastSeq = envelope.seq;
  });
  // The record rolls its hot segment past a size, so the hot segment holds the tail; seqs run from
  // 0 without a gap.
  return {
    dir,
    sessionId,
    envelopes: lastSeq + 1,
    hotLines: envelopes,
    lastSeq,
    chunks,
    segmentMb: bytes / 2 ** 20,
  };
}

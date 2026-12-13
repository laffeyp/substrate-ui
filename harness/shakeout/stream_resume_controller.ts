// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 533 — the stream resumes by event id: the controller's reconnect.
//
// The controller (RunController through NodeSubstrateClient) resumes a dropped stream through the
// `since_seq` query parameter (a new EventSource cannot set an initial Last-Event-ID). The gate
// owns its own server.py (ServerHandle) so it can drop the SSE the way the reconnect code exists
// to handle — a SIGKILL that RSTs the socket — which CDP network emulation cannot do to a
// loopback connection. A streaming turn parks; the server is SIGKILLed so the socket RSTs
// (onError → STREAM_RECONNECTING → the 1 s reconnect timer); the server restarts on the same
// port; the controller's fresh connection resumes. A second turn then grows the record past the
// pre-drop cursor. Asserts: a second STREAM_ATTACHED, STREAM_RECONNECTING, a STREAM_BATCH_FOLDED
// whose first_seq is past the pre-drop last_seq, and no duplicate transcript rows — the resume
// drew the new envelopes once, not a replay leaning on seenSeqs. The server's side of the cursor
// is stream_resume_daemon.ts.

import { RunController } from "../../web/controller/run_controller";
import { NodeSubstrateClient } from "../flows/node_substrate_client";
import { ServerHandle } from "../flows/test_server";

const PARK_TIMEOUT_MS = 90_000;
const REATTACH_TIMEOUT_MS = 20_000;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (cond()) return true;
    await sleep(100);
  }
  return cond();
}

interface Emitted {
  tag: string;
  payload: Record<string, unknown>;
}

async function main(): Promise<void> {
  const server = new ServerHandle();
  await server.start();

  const client = new NodeSubstrateClient(server.baseUrl);
  const controller = new RunController(client);
  controller.paneId = 1; // noteSkipped / batch-skip summaries only fire for a bound pane
  const emitted: Emitted[] = [];
  controller.onEvent((ev) => emitted.push({ tag: ev.tag, payload: ev.payload }));
  const attaches = () => emitted.filter((e) => e.tag === "STREAM_ATTACHED").length;

  const checks: Record<string, "pass" | "fail"> = {
    second_stream_attached: "fail",
    reconnecting_signalled: "fail",
    resume_past_last: "fail",
    no_duplicate_rows: "fail",
  };
  let detail = "";

  try {
    // A short streaming script the deterministic driver plays on each turn.
    const streamCmd = 'seq 1 300 | awk \'{ print "line " $1 ": " $1*7 }\'';
    const script: [string, string[]][] = [
      ["bash", ["echo start"]],
      ["bash", [streamCmd]],
      ["bash", ["echo done"]],
    ];

    await controller.loadDriverRoster();
    controller.pickDriver("deterministic");
    await controller.openSession({ driver: "deterministic", driverParams: { script } });

    // Turn 1 — the record the resume will pick up past.
    await controller.sendTurn("run the script");
    if (!(await until(() => controller.snapshot().parkReason != null, PARK_TIMEOUT_MS))) {
      throw new Error("turn 1 never parked");
    }
    const maxSeq = (es: { seq?: number }[]) =>
      es.reduce((m, e) => (typeof e.seq === "number" && e.seq > m ? e.seq : m), -1);
    const preDropLastSeq = maxSeq(controller.snapshot().rawEnvelopes);

    // DROP — SIGKILL the server so the socket RSTs (not a graceful SessionEnded). The client's
    // onError fires; handleStreamError emits STREAM_RECONNECTING and schedules the 1 s reconnect.
    await server.kill();
    await server.start();
    await server.waitHealthy(10_000);
    if (!(await until(() => attaches() >= 2, REATTACH_TIMEOUT_MS))) {
      throw new Error(`stream did not re-attach: ${attaches()} STREAM_ATTACHED`);
    }

    // GROW — a second turn resumes the session; its envelopes carry seq past the pre-drop cursor,
    // so the controller folds a STREAM_BATCH_FOLDED with first_seq > preDropLastSeq.
    await controller.sendTurn("run the script again");
    if (
      !(await until(
        () =>
          controller.snapshot().parkReason != null &&
          maxSeq(controller.snapshot().rawEnvelopes) > preDropLastSeq,
        PARK_TIMEOUT_MS,
      ))
    ) {
      throw new Error(`turn 2 did not grow the record past ${preDropLastSeq}`);
    }
    await sleep(500);

    if (attaches() >= 2) checks.second_stream_attached = "pass";
    if (emitted.some((e) => e.tag === "STREAM_RECONNECTING"))
      checks.reconnecting_signalled = "pass";
    if (
      emitted.some(
        (e) =>
          e.tag === "STREAM_BATCH_FOLDED" &&
          typeof e.payload.first_seq === "number" &&
          (e.payload.first_seq as number) > preDropLastSeq,
      )
    ) {
      checks.resume_past_last = "pass";
    }
    const rowSeqs = controller
      .snapshot()
      .transcript.map((r) => r.seq)
      .filter((s): s is number => typeof s === "number");
    if (rowSeqs.length === new Set(rowSeqs).size) checks.no_duplicate_rows = "pass";
    const dupSkips = emitted
      .filter((e) => e.tag === "TRANSCRIPT_ROWS_SKIPPED")
      .reduce((n, e) => {
        const reasons = (e.payload.reasons ?? {}) as Record<string, number>;
        return n + (typeof reasons.DUPLICATE_SEQ === "number" ? reasons.DUPLICATE_SEQ : 0);
      }, 0);

    detail = `preDropLastSeq=${preDropLastSeq} recordSeqs=[..${maxSeq(controller.snapshot().rawEnvelopes)}] rows=${rowSeqs.length} attaches=${attaches()} dupSeqSkips=${dupSkips}`;
  } finally {
    try {
      controller.disconnect();
    } catch {
      /* ok */
    }
    await server.stop().catch(() => undefined);
  }

  const line = Object.entries(checks)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
  if (Object.values(checks).every((v) => v === "pass")) {
    console.log(`stream_resume_controller: PASS — ${line}; ${detail}`);
    process.exit(0);
  }
  console.error(`stream_resume_controller: FAIL — ${line}; ${detail}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

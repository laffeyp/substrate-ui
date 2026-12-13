// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// CLI discovery flow. Reads /api/models, walks every entry the server
// reports under `cli` (i.e. every CLI adapter that resolved on this
// box via shutil.which), opens a session against each, sends one
// short turn, asserts a park, ends. One flow, N sub-runs — one per
// detected CLI. A box with only claude runs one sub-run; a box with
// claude+gemini+codex runs three. A box with none, or with every CLI
// unauthenticated, has nothing to drive: the flow records no tags and no
// defects. No tags are declared, so an absent CLI is not a coverage gap;
// every check on a present CLI is a defect.
//
// This is the Sprint 084 companion to the sectioned driver picker.
// The dropdown IS the roster; the shakeout proves every entry in
// the CLI section actually drives a turn end-to-end.

import { RunController } from "../../web/controller/run_controller";
import { NodeSubstrateClient } from "../shakeout/lib/client";
import { BASE_URL } from "../shakeout/lib/server";
import type { Flow, EmittedRecord, Defect } from "../shakeout/lib/flow";
import { daemonAt } from "../library/daemon_client";

const PARK_TIMEOUT_MS = 60_000;

export const flow: Flow = {
  name: "cli_discovery",
  declared: [],
  async run(): Promise<{ emitted: EmittedRecord[]; defects: Defect[] }> {
    const emitted: EmittedRecord[] = [];
    const defects: Defect[] = [];

    // Read the CLI list the server just probed.
    const daemon = daemonAt(BASE_URL);
    const roster = await daemon.json<{ cli?: string[] }>("/api/models");
    const cli = Array.isArray(roster.cli) ? roster.cli : [];

    if (cli.length === 0) {
      // No CLI on the box. Honest empty case — no defects, no emits.
      return { emitted, defects };
    }

    for (const driver of cli) {
      // Sprint 085a — probe the server's status endpoint. Not authed →
      // skip the turn drive and record an observation, not a defect.
      // A box with claude authed but codex/aider/cursor-agent/opencode
      // unauthed then reports honestly.
      try {
        const status = await daemon.json<{ authed: boolean | null }>(`/api/cli/${driver}/status`);
        if (status.authed === false) {
          console.log(`    cli_discovery: ${driver} is not authenticated; skipped`);
          continue;
        }
      } catch {
        /* status probe unreachable — try the turn anyway */
      }
      const client = new NodeSubstrateClient(BASE_URL);
      const controller = new RunController(client);
      controller.onEvent((ev) => emitted.push({ tag: ev.tag, payload: ev.payload }));
      try {
        await controller.loadDriverRoster();
        controller.pickDriver(driver);
        await controller.openSession({ driver });
        await controller.sendTurn("Say hi in three words.");
        const deadline = Date.now() + PARK_TIMEOUT_MS;
        while (Date.now() < deadline) {
          if (controller.snapshot().parkReason) break;
          await new Promise((r) => setTimeout(r, 200));
        }
        const snap = controller.snapshot();
        if (!snap.parkReason) {
          defects.push({
            category: "cli_no_park",
            observed: `driver ${driver} did not park within ${PARK_TIMEOUT_MS}ms`,
            expected: `every detected CLI drives one turn to Park`,
            reproduces: true,
            severity: "high",
          });
        }
        const modelRow = snap.transcript.find((r) => r.kind === "ModelReply");
        // A CLI that failed ends the turn with Returned model_error and a ModelError row naming its
        // exception (run_controller.ts); that is the CLI's failure, not an empty reply.
        const failed =
          snap.parkReason === "model_error"
            ? snap.transcript.find((r) => r.kind === "ModelError")
            : undefined;
        if (failed) {
          defects.push({
            category: "cli_model_error",
            observed: `driver ${driver}: ${String(failed.text).slice(0, 240)}`,
            expected: `the CLI answers the turn`,
            reproduces: true,
            severity: "high",
          });
        } else if (!modelRow || !modelRow.text || modelRow.text.length === 0) {
          defects.push({
            category: "cli_empty_reply",
            observed: `driver ${driver} returned no ModelReply text`,
            expected: `the CLI produced non-empty stdout`,
            reproduces: false,
            severity: "high",
          });
        }
        await controller.endSession("shakeout_done");
      } catch (err) {
        defects.push({
          category: "cli_drive_failed",
          observed: `driver ${driver}: ${err instanceof Error ? err.message : String(err)}`,
          expected: `session opens, turn sends, park lands`,
          reproduces: true,
          severity: "high",
        });
      } finally {
        controller.disconnect();
      }
    }
    return { emitted, defects };
  },
};

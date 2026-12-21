// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Stream drop and reconnect against a real model. Opens a session on the
// daily driver, submits a prompt that asks the model to take its time (a
// long turn is what makes the flow meaningful — the SSE has to have real
// in-flight envelopes when the server drops), then SIGTERMs the server
// mid-stream and restarts it. The socket close fires the client's onError
// handler; the controller fires STREAM_RECONNECTING; the 1s reconnect
// timer re-attaches once the server is back up; STREAM_ATTACHED fires a
// second time.
//
// Earlier revisions of this flow used SIGSTOP/SIGCONT. That leaves the
// TCP socket open with no data flowing; neither Node's http.get nor
// browser EventSource fires onError under that shape. Killing the
// process is the shape the reconnect code exists to handle.

import { RunController } from "../../src/renderer/controller/run_controller";
import { NodeSubstrateClient } from "../flows/node_substrate_client";
import { ServerHandle } from "../flows/test_server";
import { sessionDriver } from "../flows/driver_choice";
import type { Flow, EmittedRecord, Defect, FlowContext } from "../flows/flow";

const PARK_TIMEOUT_MS = 300_000;
const REATTACH_TIMEOUT_MS = 20_000;

async function until(cond: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !cond()) await new Promise((r) => setTimeout(r, 100));
}
const END_TIMEOUT_MS = 30_000;

export const flow: Flow = {
  name: "stream_reconnect",
  declared: ["STREAM_RECONNECTING", "STREAM_ATTACHED"],
  async run(ctx: FlowContext): Promise<{ emitted: EmittedRecord[]; defects: Defect[] }> {
    const client = new NodeSubstrateClient(ctx.server.baseUrl);
    const controller = new RunController(client);
    const emitted: EmittedRecord[] = [];
    controller.onEvent((ev) => emitted.push({ tag: ev.tag, payload: ev.payload }));

    const driver = await sessionDriver(ctx.server.baseUrl);
    await controller.catalog.loadDriverRoster();
    controller.form.pickDriver(driver);
    await controller.attach.openSession({ driver });

    await controller.input.sendTurn("Please count from 1 to 5, one number per line.");
    await until(() => controller.snapshot().parkReason != null, PARK_TIMEOUT_MS);

    await ctx.server.kill();
    await ctx.server.start();
    await ctx.server.waitHealthy(5000);
    await until(
      () => emitted.filter((e) => e.tag === "STREAM_ATTACHED").length >= 2,
      REATTACH_TIMEOUT_MS,
    );

    const defects: Defect[] = [];
    if (!emitted.some((e) => e.tag === "STREAM_RECONNECTING")) {
      defects.push({
        category: "reconnect_not_signaled",
        observed: "server restart did not fire STREAM_RECONNECTING",
        expected: "handleStreamError fires when the SSE socket closes",
        reproduces: true,
        severity: "high",
      });
    }
    const attaches = emitted.filter((e) => e.tag === "STREAM_ATTACHED").length;
    if (attaches < 2) {
      defects.push({
        category: "reconnect_no_reattach",
        observed: `only ${attaches} STREAM_ATTACHED fired`,
        expected: "at least two — one at open, one on recovery",
        reproduces: true,
        severity: "high",
      });
    }

    try {
      await controller.attach.endSession("shakeout_reconnect_done");
    } catch {}
    const endDeadline = Date.now() + END_TIMEOUT_MS;
    while (Date.now() < endDeadline) {
      if (controller.snapshot().sessionId === null) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    controller.disconnect();
    return { emitted, defects };
  },
};

// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/vm_smoke.ts — drives src/renderer/controller/RunController against a real server.
//
// Verifies the Presentation Model does what its public API says without any
// shell in the loop. Runs in Node (fetch + a tiny SSE reader over http).
// Starts its own server (flows/test_server.ts: ephemeral port, scratch SUBSTRATE_HOME);
// SUBSTRATE_UI_BASE points it at a running one instead.
//
// Pass path: driver roster non-empty, session opens on deterministic, the
// envelope stream carries UserMessage, ModelReply and Park, the slash commands
// act, and endSession leaves the session ended on the server.

import { RunController } from "../src/renderer/controller/run_controller";
import { NodeSubstrateClient } from "./flows/node_substrate_client";
import { ServerHandle } from "./flows/test_server";

async function main() {
  const own = process.env.SUBSTRATE_UI_BASE ? null : new ServerHandle();
  if (own) await own.start();
  try {
    await smoke(own ? own.baseUrl : String(process.env.SUBSTRATE_UI_BASE));
  } finally {
    if (own) await own.stop();
  }
}

async function smoke(BASE: string) {
  const client = new NodeSubstrateClient(BASE);
  const controller = new RunController(client);

  let steps = 0;
  let failed: string | null = null;
  function step(name: string, ok: boolean, detail?: string) {
    steps++;
    const mark = ok ? "ok" : "FAIL";
    console.log(`  · ${name} … ${mark}${detail ? " — " + detail : ""}`);
    if (!ok && !failed) failed = `${name}: ${detail || "assertion failed"}`;
  }

  const emittedTags: string[] = [];
  controller.onEvent((ev) => {
    emittedTags.push(ev.tag);
  });

  await controller.catalog.loadDriverRoster();
  const rosterSnap = controller.snapshot();
  step(
    "driver roster loads",
    rosterSnap.driverRoster.length > 0,
    `${rosterSnap.driverRoster.length} entries, default ${rosterSnap.driverDefault}`,
  );

  await controller.attach.openSession({ driver: "deterministic" });
  const openSnap = controller.snapshot();
  step(
    "session opens on deterministic",
    !!openSnap.sessionId && openSnap.driver === "deterministic",
    openSnap.sessionId || "no session_id",
  );

  await controller.input.sendTurn("hello substrate — smoke test");

  const parkDeadline = Date.now() + 15000;
  while (Date.now() < parkDeadline) {
    if (controller.snapshot().parkReason) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const afterTurn = controller.snapshot();
  step(
    "transcript grows past the local echo",
    afterTurn.transcript.length >= 2,
    `${afterTurn.transcript.length} rows`,
  );
  const envKinds = new Set(afterTurn.rawEnvelopes.map((e) => e.kind));
  step(
    "UserMessage, ModelReply, Returned envelopes on the stream",
    ["UserMessage", "ModelReply", "Returned"].every((k) => envKinds.has(k)),
    `saw ${Array.from(envKinds).join(", ")}`,
  );
  step("park reason recorded", !!afterTurn.parkReason, afterTurn.parkReason || "(none)");

  await controller.commands.submitLine("/help");
  const helpSnap = controller.snapshot();
  const helpRow = helpSnap.transcript.find((r) => r.kind === "SlashHelp") as
    ((typeof helpSnap.transcript)[number] & { helpRows?: { usage: string }[] }) | undefined;
  const helpCount = helpRow?.helpRows?.length ?? 0;
  step(
    "/help renders a slash-command listing",
    !!helpRow && helpCount > 0,
    helpRow ? `${helpCount} commands, first ${helpRow.helpRows?.[0]?.usage}` : "(no help row)",
  );

  const entry =
    controller.commands.slashCatalog().find((command) => command.name === "model")?.choices?.[0] ??
    "";
  await controller.commands.submitLine(`/model ${entry}`);
  const modelSnap = controller.snapshot();
  step(
    "/model sets driver",
    modelSnap.driver === entry.split(" ")[0],
    modelSnap.driver ?? "(none)",
  );

  await controller.commands.submitLine("/ls");
  const lsSnap = controller.snapshot();
  const lsRow = lsSnap.transcript.find((r) => r.kind === "SlashListed");
  step(
    "/ls appends a transcript row from loadLiveSessions",
    !!lsRow,
    lsRow?.text?.slice(0, 60) ?? "(no /ls row)",
  );

  await controller.commands.submitLine("/unknownslash");
  const unkSnap = controller.snapshot();
  const unkRow = unkSnap.transcript.find((r) => r.text.startsWith("unknown slash: /unknownslash"));
  step(
    "unknown slash surfaces a warning row",
    !!unkRow,
    unkRow?.text?.slice(0, 60) ?? "(no warning)",
  );

  const sid = controller.snapshot().sessionId;
  await controller.attach.endSession("smoke_test_done");
  const endDeadline = Date.now() + 5000;
  while (Date.now() < endDeadline) {
    if (controller.snapshot().sessionId === null) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const closed = controller.snapshot();
  step(
    "session ends cleanly (client)",
    closed.sessionId === null,
    closed.endedReason || "(no reason)",
  );
  const server = sid
    ? await client.fetchJson<{ status?: string }>(`/api/session/${encodeURIComponent(sid)}`)
    : null;
  const serverStatus = server && server.ok ? server.data.status : "(unread)";
  step("session ended on the server", serverStatus === "ended", String(serverStatus));

  const expectedTags = [
    "DRIVER_ROSTER_LOADED",
    "SESSION_OPEN_REQUESTED",
    "SESSION_OPEN_ACKED",
    "STREAM_ATTACHED",
    "TURN_SUBMITTED",
    "TURN_ACK",
    "STREAM_BATCH_FOLDED",
    "TURN_PARKED",
    "SLASH_ROUTED",
    "DRIVER_PICKED",
    "SESSION_END_REQUESTED",
    "SESSION_ENDED_LOCAL",
    "STREAM_CLOSED",
  ];
  const missingTags = expectedTags.filter((t) => !emittedTags.includes(t));
  step(
    "controller emits every declared tag",
    missingTags.length === 0,
    missingTags.length
      ? `missing ${missingTags.join(", ")}`
      : `saw ${new Set(emittedTags).size} distinct`,
  );

  controller.disconnect();
  console.log("");
  console.log(`summary: ${steps} steps, ${failed ? "FAILED at " + failed : "all pass"}`);
  process.exitCode = failed ? 1 : 0;
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

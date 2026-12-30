// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Slash router. Opens one session, then drives every slash command the controller has
// (run_controller.ts slashCommands: help, model, name, list, interrupt, clear, exit) and checks
// what each one did, not only that it was routed: SLASH_ROUTED fires before the lookup, so it alone
// would pass for a command that does not exist. Unknown commands must fire SLASH_UNKNOWN; known
// ones must not.

import { RunController } from "../../src/renderer/controller/run_controller";
import { NodeSubstrateClient } from "../flows/node_substrate_client";
import { sessionDriver } from "../flows/driver_choice";
import type { Flow, EmittedRecord, Defect, FlowContext } from "../flows/flow";

const UNKNOWN = ["/unknownslashfoobar", "/tools", "/workspace", "/isolate"];

export const flow: Flow = {
  name: "slash_router",
  declared: ["SLASH_ROUTED", "SLASH_UNKNOWN"],
  async run(ctx: FlowContext): Promise<{ emitted: EmittedRecord[]; defects: Defect[] }> {
    const client = new NodeSubstrateClient(ctx.server.baseUrl);
    const controller = new RunController(client);
    const emitted: EmittedRecord[] = [];
    controller.onEvent((ev) => emitted.push({ tag: ev.tag, payload: ev.payload }));
    const defects: Defect[] = [];
    const fail = (category: string, observed: string, expected: string) =>
      defects.push({ category, observed, expected, reproduces: true, severity: "high" });

    const driver = await sessionDriver(ctx.server.baseUrl);
    await controller.catalog.loadDriverRoster();
    controller.form.pickDriver(driver);
    await controller.attach.openSession({ driver });
    const sid = controller.snapshot().sessionId;
    if (!sid) {
      fail(
        "no_session",
        "openSession left no session id",
        "a session to drive the slashes against",
      );
      controller.disconnect();
      return { emitted, defects };
    }
    const rows = () => controller.snapshot().transcript;

    await controller.commands.submitLine("/help");
    const help = rows().find((r) => r.kind === "SlashHelp") as { helpRows?: unknown[] } | undefined;
    if (!help?.helpRows?.length)
      fail(
        "help_no_listing",
        help ? "a SlashHelp row with no commands" : "no SlashHelp row",
        "/help lists the commands",
      );

    const entry =
      controller.commands.slashCatalog().find((command) => command.name === "model")
        ?.choices?.[0] ?? "";
    await controller.commands.submitLine(`/model ${entry}`);
    if (controller.snapshot().driver !== entry.split(" ")[0])
      fail("model_not_set", `driver ${controller.snapshot().driver}`, "/model sets the driver");

    await controller.commands.submitLine("/name shakeout-slash");
    const named = await client.fetchJson<{ name?: string | null }>(
      `/api/session/${encodeURIComponent(sid)}`,
      { method: "GET" },
    );
    if (!named.ok || named.data.name !== "shakeout-slash")
      fail("name_not_persisted", JSON.stringify(named), "/name renames the session on the server");

    await controller.commands.submitLine("/list");
    if (!rows().some((r) => r.kind === "SlashListed"))
      fail("list_no_row", "no SlashListed row", "/list appends the session list");

    await controller.commands.submitLine("/interrupt");

    await controller.commands.submitLine("/clear");
    if (rows().length !== 0)
      fail(
        "clear_left_rows",
        `${rows().length} rows after /clear`,
        "/clear empties the transcript",
      );

    for (const line of UNKNOWN) await controller.commands.submitLine(line);
    const unknown = new Set(
      emitted.filter((e) => e.tag === "SLASH_UNKNOWN").map((e) => String(e.payload.cmd)),
    );
    for (const line of UNKNOWN) {
      if (!unknown.has(line.slice(1)))
        fail(
          "unknown_not_flagged",
          `${line} fired no SLASH_UNKNOWN`,
          "every unknown command is flagged",
        );
    }
    for (const known of ["help", "model", "name", "list", "interrupt", "clear"]) {
      if (unknown.has(known))
        fail(
          "known_flagged_unknown",
          `/${known} fired SLASH_UNKNOWN`,
          "known commands are dispatched",
        );
    }

    await controller.commands.submitLine("/exit");
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline && controller.snapshot().sessionId !== null)
      await new Promise((r) => setTimeout(r, 100));
    const ended = await client.fetchJson<{ status?: string }>(
      `/api/session/${encodeURIComponent(sid)}`,
      { method: "GET" },
    );
    const endedStatus = ended.ok ? ended.data.status : `HTTP ${ended.status}`;
    if (endedStatus !== "ended")
      fail(
        "exit_not_ended",
        `server status ${endedStatus}`,
        "/exit ends the session on the server",
      );

    controller.disconnect();
    return { emitted, defects };
  },
};

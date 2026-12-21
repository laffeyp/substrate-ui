// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Cold boot flow: build a controller, run the four bootloaders, read
// the tag trace. No session opened. No turn submitted.

import { RunController } from "../../src/renderer/controller/run_controller";
import { NodeSubstrateClient } from "./node_substrate_client";
import type { Flow, EmittedRecord, Defect, FlowContext } from "./flow";

export const flow: Flow = {
  name: "cold_boot",
  declared: [
    "DRIVER_ROSTER_LOADED",
    "SESSIONS_LOADED",
    "WORKSPACES_LOADED",
    "BUNDLE_ROSTER_LOADED",
  ],
  async run(ctx: FlowContext): Promise<{ emitted: EmittedRecord[]; defects: Defect[] }> {
    const client = new NodeSubstrateClient(ctx.server.baseUrl);
    const controller = new RunController(client);
    const emitted: EmittedRecord[] = [];
    controller.onEvent((ev) => emitted.push({ tag: ev.tag, payload: ev.payload }));

    await Promise.all([
      controller.catalog.loadDriverRoster(),
      controller.catalog.loadLiveSessions(),
      controller.catalog.loadRecentWorkspaces(),
      controller.catalog.loadBundleRoster(),
    ]);

    const defects: Defect[] = [];
    const snap = controller.snapshot();
    if (snap.driverRoster.length === 0) {
      defects.push({
        category: "empty_roster",
        observed: "driverRoster is empty after loadDriverRoster",
        expected: "driverRoster has at least one entry from /api/models",
        reproduces: true,
        severity: "high",
      });
    }
    if (snap.driverDefault === null && snap.driverRoster.length > 0) {
      defects.push({
        category: "no_default_driver",
        observed: "driverRoster non-empty but driverDefault is null",
        expected: "driverDefault names the server's chosen default",
        reproduces: true,
        severity: "medium",
      });
    }

    controller.disconnect();
    return { emitted, defects };
  },
};

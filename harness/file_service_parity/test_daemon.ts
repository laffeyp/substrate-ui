// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The server the gate starts on a fresh state root, and a session of it over a given workspace.

import { ServerHandle } from "../flows/test_server";
import { daemonAt } from "../library/daemon_client";

export const local = new ServerHandle();

export async function session(workspace: string): Promise<string> {
  const made = await daemonAt(local.baseUrl).post("/api/session", {
    driver: "deterministic",
    workspace,
    make_repository: false,
  });
  return String(made.session_id);
}

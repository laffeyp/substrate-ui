// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { join } from "node:path";
import {
  DaemonRequests,
  daemonSocketPath,
  type RequestResult,
} from "../electron/window_host/requests";
import { installRecords, type SessionManifest } from "./library/committed_records";
import { ServerHandle } from "./shakeout/lib/server";

export const FIXTURES = join(__dirname, "fixtures", "golden_master");
/** A Unix socket path is limited to sizeof(sun_path): 104 bytes on macOS (unix(4)). */
const SOCKET_PATH_LIMIT = 104;

let failures = 0;
export function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

export interface DaemonRig {
  requests: DaemonRequests;
  manifests: Record<string, SessionManifest>;
}

export async function withDaemon(body: (rig: DaemonRig) => Promise<void>): Promise<void> {
  delete process.env.SUBSTRATE_DAEMON_SOCK;
  const server = new ServerHandle();
  const socketPath = daemonSocketPath({ SUBSTRATE_HOME: server.substrateHome });
  if (socketPath.length >= SOCKET_PATH_LIMIT)
    throw new Error(
      `the daemon's socket path is ${socketPath.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}: ${socketPath}`,
    );
  const manifests = installRecords(server.substrateHome, FIXTURES);
  const requests = new DaemonRequests({ socketPath });
  try {
    await server.start();
    await body({ requests, manifests });
  } finally {
    requests.destroy();
    await server.stop();
  }
}

export function burst(requests: DaemonRequests): Promise<RequestResult[]> {
  return Promise.all(
    Array.from({ length: 100 }, () =>
      requests.request({ path: "/api/bundles", deadlineMs: 20_000 }),
    ),
  );
}

export function runTest(name: string, body: () => void | Promise<void>): void {
  Promise.resolve()
    .then(body)
    .then(() => {
      console.log(failures === 0 ? `${name}: ok` : `${name}: ${failures} check(s) FAILED`);
      process.exit(failures === 0 ? 0 : 1);
    })
    .catch((err: unknown) => {
      console.error(
        `${name}: FAIL (no verdict) — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
      );
      process.exit(2);
    });
}

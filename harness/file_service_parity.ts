// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/file_service_parity.ts: the file service in the service host answers what the daemon
// answers.
//
// A Node script, no Electron. It starts the daemon from server.py on a fresh state root and runs
// the cases of each moved route against the daemon over HTTP, the service host's file service over
// a port, and the window host's routing of the page's requests over that service. Each answerer
// that changes files has a workspace of its own, built the same way.
//
// FILE_PARITY_ONLY=watch, reads, listing, diff, search or write runs that group alone. Exit 0:
// every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import { daemonSocketPath } from "../src/window_host/requests";
import { caseDiffs } from "./file_service_parity/diffs";
import { caseListings } from "./file_service_parity/listings";
import { caseReads } from "./file_service_parity/reads";
import { printVerdict, runGroup } from "./file_service_parity/report";
import { caseSearches } from "./file_service_parity/searches";
import { local } from "./file_service_parity/test_daemon";
import { checkIgnored, watchCases } from "./file_service_parity/watch_cases";
import { caseWriteGroup } from "./file_service_parity/writes";

const SOCKET_PATH_LIMIT = 104;

function exitAfterFlush(code: number): void {
  process.stderr.write("", () => process.stdout.write("", () => process.exit(code)));
}

async function runGroups(only: string | undefined, socketPath: string): Promise<void> {
  const groups: Array<[string, (socketPath: string) => Promise<void>]> = [
    ["watch", watchCases],
    ["reads", caseReads],
    ["listing", caseListings],
    ["diff", caseDiffs],
    ["search", caseSearches],
    ["write", caseWriteGroup],
  ];
  for (const [name, run] of groups)
    if (only === undefined || only === name) await runGroup(name, () => run(socketPath));
}

async function main(): Promise<number> {
  checkIgnored();
  delete process.env.SUBSTRATE_DAEMON_SOCK;
  const socketPath = daemonSocketPath({ SUBSTRATE_HOME: local.substrateHome });
  if (socketPath.length >= SOCKET_PATH_LIMIT)
    throw new Error(
      `the daemon's socket path is ${socketPath.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}: ${socketPath}`,
    );
  try {
    await local.start();
    await runGroups(process.env.FILE_PARITY_ONLY, socketPath);
  } finally {
    await local.stop();
  }
  return printVerdict();
}

main()
  .then((code) => exitAfterFlush(code))
  .catch((err: unknown) => {
    console.error(
      `file_service_parity: FAIL (no verdict) — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
    );
    exitAfterFlush(2);
  });

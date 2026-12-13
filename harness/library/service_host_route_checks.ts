// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { DaemonWatch, RelayRequest } from "./daemon_relay_contract";

export function readsNotAtDaemon(
  relay: DaemonWatch,
  expectedAtDaemon: (request: RelayRequest) => boolean = () => false,
): string[] {
  const moved = [
    ...relay.seen({
      method: "GET",
      path: /^\/api\/session\/[^/]+\/(file|lines|bytes|files|files\/list|files\/find|diff|search)$/,
    }),
    ...relay.seen({ method: "POST", path: /^\/api\/session\/[^/]+\/search(\/replace)?$/ }),
  ].filter((request) => !expectedAtDaemon(request));
  const manifests = relay.seen({ method: "GET", path: /^\/api\/session\/[^/]+$/ });
  const failed: string[] = [];
  if (moved.length > 0)
    failed.push(
      `the daemon was asked for ${moved.length} request(s) of the moved routes: ${moved
        .slice(0, 3)
        .map((request) => request.path)
        .join("; ")}`,
    );
  if (manifests.length === 0)
    failed.push(
      `control: the relay saw no session manifest, so it saw nothing of the daemon's requests (${relay.describe()})`,
    );
  return failed;
}

export function writesNotAtDaemon(
  relay: DaemonWatch,
  expectSaves = true,
  expectedAtDaemon: (request: RelayRequest) => boolean = () => false,
): string[] {
  const wrote = relay
    .seen({ method: "PUT", path: /^\/api\/session\/[^/]+\/file$/ })
    .filter((request) => request.status === 200 && !expectedAtDaemon(request));
  const asked = relay.seen({ method: "POST", path: /^\/api\/session\/[^/]+\/file\/written$/ });
  const failed: string[] = [];
  if (wrote.length > 0)
    failed.push(
      `the daemon wrote ${wrote.length} file(s) itself (PUT answered 200): ${wrote
        .slice(0, 3)
        .map((request) => request.path)
        .join("; ")}`,
    );
  if (expectSaves && asked.length === 0)
    failed.push(
      `control: the daemon was asked to put no edit on the record, so the service host saved nothing or the relay saw nothing (${relay.describe()})`,
    );
  return failed;
}

// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { DaemonWatch, RelayRequest } from "./daemon_relay_contract";

/** Sprints 713 to 716: the read group (`/file`, `/lines`, `/bytes`), the listing group (`/files`,
 *  `/files/list`, `/files/find`), the diff group (`/diff`, a whole read or one file's hunks) and
 *  the search group (GET and POST `/search`, POST `/search/replace`) are the service host's, not
 *  the daemon's. What the relay in front of the daemon's socket saw of them: the requests (none,
 *  when the editor's reads, listings and diffs went to the service host) and the session manifests
 *  the window host reads each workspace from (the control: the relay does see the daemon's
 *  requests). Returns the failures, one line each; empty when those routes stayed off the daemon.
 *  `expectedAtDaemon` names, in the gate's code and with its reason there, the requests a gate
 *  sends that the daemon is meant to answer (a path outside the workspace, which the service host
 *  refuses and the daemon answers with its 400). The writes are `writesNotAtDaemon`'s (sprint 717).
 */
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

/** Sprint 717: a save (`PUT /api/session/<id>/file`) is the service host's, not the daemon's: it
 *  writes the file and asks the daemon, which owns the record, to put the edit on it (`POST
 *  /api/session/<id>/file/written`). What the relay in front of the daemon's socket saw: no PUT the
 *  daemon answered 200 (it wrote no file; a save it refused, with a 409 or a 400, reaches it and is
 *  not one), and, when the gate saves (`expectSaves`), the asks for the record (the control: the
 *  relay does see the daemon's requests, and the service host does ask it). `expectedAtDaemon`
 *  names, in the gate's code and with its reason there, a PUT the daemon is meant to write. Returns
 *  the failures, one line each. */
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

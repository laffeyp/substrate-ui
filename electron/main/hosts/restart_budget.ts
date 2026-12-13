// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { log } from "../log_file";

/** Sprint 682: the most restarts one host (a window's, or the service host) gets inside one minute.
 *  A host that dies at once on each start would otherwise be forked as fast as it dies; past the
 *  bound main logs it and leaves the host stopped, and the pane that cannot reach it keeps drawing
 *  STREAM_RECONNECTING. */
const HOST_RESTART_LIMIT = 5;
const HOST_RESTART_WINDOW_MS = 60_000;
const restartsAt = new Map<string, number[]>();

export function mayRestartHost(who: string): boolean {
  const now = Date.now();
  const recent = (restartsAt.get(who) ?? []).filter((at) => now - at < HOST_RESTART_WINDOW_MS);
  if (recent.length >= HOST_RESTART_LIMIT) {
    restartsAt.set(who, recent);
    log(
      who +
        " host ended " +
        (recent.length + 1) +
        " times in " +
        HOST_RESTART_WINDOW_MS / 1000 +
        " s; not restarted",
    );
    return false;
  }
  recent.push(now);
  restartsAt.set(who, recent);
  return true;
}

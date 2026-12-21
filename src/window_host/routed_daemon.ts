// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The daemon as the window host's links see it: a request whose route has moved goes to the service
// host, and every other goes to the daemon.
//
// The daemon keeps the table of sessions, so a moved request first reads the session's workspace
// from the daemon's manifest, then asks the service host over its link: `{ op: "watch", id,
// session, root }` for a stream, `{ op: "read", id, route, session, root, query, body? }` for a
// request, `{ op: "cancel", id }` to end either. A watch answers `open`, `bytes` and `end`; its
// bytes are parsed as the daemon's stream is, so the page's handlers are called the same way. A
// read answers `{ ev: "answer", status, statusText, headers, bytes }`.
//
// Whatever the service host does not answer (`refused`, a manifest that names no absolute folder, a
// link that closed under a read) goes to the daemon whole, with what is left of the request's
// deadline. With no link yet, a request waits for one under its deadline. A link that closes under
// a stream ends the stream as a cut socket does, and the page reconnects.

import type { IncomingHttpHeaders } from "node:http";
import type { ReadRoute } from "../service_host/files";
import { movedRequest, movedStreamSession } from "./moved_routes";
import { Cancelled } from "./operation";
import type {
  DaemonLike,
  RequestResult,
  RequestSpec,
  StreamEnd,
  StreamHandle,
  StreamSpec,
} from "./requests";
import type { ServiceLink, ServiceMessage } from "./service_link";
import { SseParser } from "./sse_parser";

function workspaceFromManifest(result: Awaited<ReturnType<DaemonLike["request"]>>): string | null {
  if (result.kind !== "response" || result.status !== 200) return null;
  try {
    const workspace = (JSON.parse(result.body.toString("utf8")) as { workspace?: unknown })
      .workspace;
    return typeof workspace === "string" && workspace.startsWith("/") ? workspace : null;
  } catch {
    return null;
  }
}

function openMovedStream(
  daemon: DaemonLike,
  service: ServiceLink,
  spec: StreamSpec,
  session: string,
): StreamHandle {
  const { handlers } = spec;
  let over = false;
  let delegated: StreamHandle | null = null;
  let id: string | null = null;
  let stopWaiting: () => void = () => undefined;
  const lookup = new AbortController();
  const finish = (end: StreamEnd): void => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    stopWaiting();
    lookup.abort();
    if (id !== null) {
      service.forget(id);
      id = null;
    }
    handlers.onEnd(end);
  };
  const timer = setTimeout(
    () => finish({ kind: "timeout", deadlineMs: spec.openDeadlineMs }),
    spec.openDeadlineMs,
  );
  const toDaemon = (): void => {
    if (over) return;
    clearTimeout(timer);
    stopWaiting();
    if (id !== null) {
      service.forget(id);
      id = null;
    }
    delegated = daemon.openStream(spec);
  };
  const parser = new SseParser({
    onRetry: (ms) => handlers.onRetry?.(ms),
    lastEventId: spec.events?.lastEventId ?? "",
  });
  let reportedId = spec.events?.lastEventId ?? "";
  const feed = (bytes: ArrayBuffer): void => {
    for (const event of parser.push(new Uint8Array(bytes))) {
      if (over) return;
      handlers.onEvent?.(event);
    }
    if (!over && parser.lastEventId !== reportedId) {
      reportedId = parser.lastEventId;
      handlers.onId?.(reportedId);
    }
  };
  const onMessage = (m: ServiceMessage): void => {
    if (over) return;
    switch (m.ev) {
      case "refused":
        toDaemon();
        break;
      case "open":
        clearTimeout(timer);
        handlers.onOpen();
        break;
      case "bytes":
        if (m.bytes instanceof ArrayBuffer) feed(m.bytes);
        break;
      case "end":
        finish({
          kind: "error",
          reason: typeof m.reason === "string" ? m.reason : "the service host ended the watch",
        });
        break;
      case "link_closed":
        finish({ kind: "error", reason: "the link to the service host closed" });
        break;
    }
  };
  void daemon
    .request({
      path: `/api/session/${encodeURIComponent(session)}`,
      method: "GET",
      deadlineMs: spec.openDeadlineMs,
      signal: lookup.signal,
    })
    .then((result) => {
      if (over) return;
      const root = workspaceFromManifest(result);
      if (root === null) {
        toDaemon();
        return;
      }
      stopWaiting = service.whenLinked(() => {
        if (over) return;
        id = service.newId();
        service.listen(id, onMessage);
        service.post({ op: "watch", id, session, root });
      });
    });
  return {
    cancel: (why = "cancelled") => {
      if (delegated) {
        delegated.cancel(why);
        return;
      }
      if (id !== null && !over) service.post({ op: "cancel", id });
      finish({ kind: "cancelled", why });
    },
  };
}

function answerResult(m: ServiceMessage): RequestResult | null {
  if (
    typeof m.status !== "number" ||
    typeof m.statusText !== "string" ||
    !(m.bytes instanceof ArrayBuffer) ||
    !Array.isArray(m.headers)
  )
    return null;
  const headers: IncomingHttpHeaders = {};
  for (const pair of m.headers as unknown[]) {
    if (Array.isArray(pair) && typeof pair[0] === "string" && typeof pair[1] === "string")
      headers[pair[0]] = pair[1];
  }
  return {
    kind: "response",
    status: m.status,
    statusText: m.statusText,
    headers,
    body: Buffer.from(m.bytes),
    retries: 0,
    queuedMs: 0,
    reusedSocket: false,
  };
}

function movedRead(
  daemon: DaemonLike,
  service: ServiceLink,
  spec: RequestSpec,
  moved: { route: ReadRoute; session: string; query: string; body?: string },
): Promise<RequestResult> {
  return new Promise<RequestResult>((resolve) => {
    const began = Date.now();
    let over = false;
    let id: string | null = null;
    let stopWaiting: () => void = () => undefined;
    const lookup = new AbortController();
    const settle = (): boolean => {
      if (over) return false;
      over = true;
      clearTimeout(timer);
      spec.signal?.removeEventListener("abort", onAbort);
      stopWaiting();
      lookup.abort();
      if (id !== null) {
        service.post({ op: "cancel", id });
        service.forget(id);
        id = null;
      }
      return true;
    };
    const finish = (result: RequestResult): void => {
      if (settle()) resolve(result);
    };
    const toDaemon = (): void => {
      if (!settle()) return;
      resolve(
        daemon.request({
          ...spec,
          deadlineMs: Math.max(1, spec.deadlineMs - (Date.now() - began)),
        }),
      );
    };
    const timer = setTimeout(
      () => finish({ kind: "timeout", deadlineMs: spec.deadlineMs, retries: 0 }),
      spec.deadlineMs,
    );
    function onAbort(): void {
      const reason: unknown = spec.signal?.reason;
      finish({
        kind: "cancelled",
        why: reason instanceof Cancelled ? reason.why : "cancelled",
        retries: 0,
      });
    }
    const onMessage = (m: ServiceMessage): void => {
      if (m.ev === "answer") {
        const result = answerResult(m);
        if (result) finish(result);
        else toDaemon();
      } else if (m.ev === "refused" || m.ev === "link_closed") toDaemon();
    };
    if (spec.signal?.aborted) {
      onAbort();
      return;
    }
    spec.signal?.addEventListener("abort", onAbort, { once: true });
    void daemon
      .request({
        path: `/api/session/${encodeURIComponent(moved.session)}`,
        method: "GET",
        deadlineMs: spec.deadlineMs,
        signal: lookup.signal,
      })
      .then((result) => {
        if (over) return;
        const root = workspaceFromManifest(result);
        if (root === null) {
          toDaemon();
          return;
        }
        stopWaiting = service.whenLinked(() => {
          if (over) return;
          id = service.newId();
          service.listen(id, onMessage);
          service.post({
            op: "read",
            id,
            route: moved.route,
            session: moved.session,
            root,
            query: moved.query,
            ...(moved.body === undefined ? {} : { body: moved.body }),
          });
        });
      });
  });
}

export function routedDaemon(daemon: DaemonLike, service: ServiceLink): DaemonLike {
  return {
    request: (spec) => {
      const moved = movedRequest(spec.method, spec.path, spec.body);
      return moved === null ? daemon.request(spec) : movedRead(daemon, service, spec, moved);
    },
    openStream: (spec) => {
      const session = spec.events ? movedStreamSession(spec.path) : null;
      return session === null
        ? daemon.openStream(spec)
        : openMovedStream(daemon, service, spec, session);
    },
  };
}

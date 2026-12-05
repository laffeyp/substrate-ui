// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/window_host/main.ts
// Sprint 677 (connection refactor, stage 3): the window host's entry.
//
// A utility process, one per window. electron/main.ts forks it when it creates the window and kills it
// when the window closes (design paper r5, "Two kinds of host process"). This is the skeleton the later
// cards fill: it keeps a table of pane links and answers a ping on each with a pong. The window does not
// talk to its host yet; the first consumer is card 681 (a pane's record stream), and requests move in with
// card 680.
//
// How a pane link arrives: main posts `{ type: "pane", pane }` on process.parentPort with one end of a
// MessageChannelMain in `ports` (WORKING_AGREEMENT.md, "Electron 44.9.1: utility processes and ports").
// The measured shape is process/planning/2026-12-04-connection-architecture-refactor/prototype/window_host.cjs.
//
// Sprint 681 (the walking skeleton): a pane's record stream runs here. The page posts `{ op: "stream", id, session,
// since }` on its pane's port; the host opens the session's record stream with requests.ts (Node `http` over
// daemon.sock) and posts back, for that id, the events `EventSource` gave the page's client (web/vm/client.ts
// `_openSse`) and harness/golden_master.ts records: `{ ev: "open" }`, `{ ev: "envelopes", envelopes }` (sprint 686: the envelopes of one socket read, in order, as one message), then one of
// `{ ev: "close" }` or `{ ev: "error", reason }`. `{ op: "cancel", id }` ends the stream and nothing is posted for
// it. A pane's port closing cancels every stream the pane holds.
//
// Sprint 687: a record stream by its directory runs the same way. The page posts `{ op: "stream_path", id, root,
// since }`; the host opens `/api/records/by-path/events` and answers with the same events. The by-path route sends
// no `end` event, so its stream ends as `{ ev: "error" }` when the socket closes (requests.ts), as `EventSource`
// reported it.

import { DaemonRequests, recordEventsPath, sessionEventsPath, type StreamEnd, type StreamHandle } from "./requests";

const parentPort = process.parentPort;

/** The deadline on a stream's open: the connect, its retries and the response head. Once the stream is open it has
 *  none. `EventSource` has no such deadline, and a stream that cannot open ends as `error`, which the pane's
 *  controller answers by trying again after a second (`SessionController.handleStreamError`). */
const STREAM_OPEN_DEADLINE_MS = 30_000;

/** This host's connection to the daemon: every stream and request of this window's panes. */
const daemon = new DaemonRequests();

/** What the page is told when a stream ends, as `EventSource` would have ended it. A status other than 200 fails an
 *  `EventSource` for good (`readyState` CLOSED), which the client reports as `onClose`; a socket that ends without
 *  the server's `end` event, a connect that fails and an open that passes its deadline leave it reconnecting, which
 *  the client reports as `onError`. A cancel is the page's own act and is not reported. */
function endEvent(end: StreamEnd): { ev: "close" } | { ev: "error"; reason: string } | null {
  switch (end.kind) {
    case "close": return { ev: "close" };
    case "error": return { ev: "error", reason: end.reason };
    case "cancelled": return null;
    case "timeout": return { ev: "error", reason: `no response within ${end.deadlineMs} ms` };
    case "failed": return end.status !== undefined ? { ev: "close" } : { ev: "error", reason: end.code };
  }
}

/** The pane links this host holds, by pane id: the end of each pane's channel that main posted here. */
const paneLinks = new Map<number, Electron.MessagePortMain>();

function attachPane(pane: number, port: Electron.MessagePortMain) {
  // A pane that is linked again (its window reloaded, or main restarted its link) replaces its old link.
  const old = paneLinks.get(pane);
  if (old && old !== port) { try { old.close(); } catch { /* already closed */ } }
  paneLinks.set(pane, port);
  /** A stream this pane holds open: its handle, and the envelopes read from the socket and not yet posted. */
  interface OpenStream { handle: StreamHandle | null; batch: unknown[]; scheduled: boolean; dropped: boolean }
  /** The streams this pane holds open, by the id the page gave each. */
  const streams = new Map<string, OpenStream>();
  const post = (message: unknown): void => { try { port.postMessage(message); } catch { /* the port closed */ } };
  /** Ends a stream the pane no longer wants: what it had read and not posted is dropped, so a cancel posts nothing. */
  const drop = (stream: OpenStream, why: string): void => {
    stream.dropped = true;
    stream.batch = [];
    stream.handle?.cancel(why);
  };
  port.on("message", (ev) => {
    const m = ev.data as { op?: string; id?: unknown; t?: number; session?: unknown; root?: unknown; since?: unknown } | null;
    if (!m) return;
    if (m.op === "ping") post({ ev: "pong", id: m.id, t: m.t, pid: process.pid });
    else if (m.op === "stream" || m.op === "stream_path") {
      const by = m.op === "stream" ? m.session : m.root;
      if (typeof m.id !== "string" || typeof by !== "string" || by === "" || !Number.isSafeInteger(m.since) || streams.has(m.id)) return;
      const id = m.id;
      const since = m.since as number;
      const stream: OpenStream = { handle: null, batch: [], scheduled: false, dropped: false };
      /** Posts the envelopes read since the last post as one message, in the order read. */
      const flush = (): void => {
        stream.scheduled = false;
        if (stream.dropped || stream.batch.length === 0) return;
        const envelopes = stream.batch;
        stream.batch = [];
        post({ id, ev: "envelopes", envelopes });
      };
      streams.set(id, stream);
      stream.handle = daemon.openStream({
        path: m.op === "stream" ? sessionEventsPath(by, since) : recordEventsPath(by, since),
        openDeadlineMs: STREAM_OPEN_DEADLINE_MS,
        handlers: {
          onOpen: () => post({ id, ev: "open" }),
          // One socket read parses into many frames, each handed here in turn, inside one `data` callback. The
          // microtask runs when that callback returns, so the frames of one read go out as one message: the page
          // takes in a read's worth of envelopes per task, as `EventSource` does, where a message each costs the
          // page a task each.
          onEnvelope: (envelope) => {
            stream.batch.push(envelope);
            if (!stream.scheduled) { stream.scheduled = true; queueMicrotask(flush); }
          },
          onEnd: (end) => {
            flush();
            streams.delete(id);
            const event = endEvent(end);
            if (event) post({ id, ...event });
          },
        },
      });
    } else if (m.op === "cancel" && typeof m.id === "string") {
      const stream = streams.get(m.id);
      streams.delete(m.id);
      if (stream) drop(stream, "cancelled by its pane");
    }
  });
  // The port's `close` event is the host's only signal that the pane's side is gone (prototype section 3).
  port.on("close", () => {
    if (paneLinks.get(pane) === port) paneLinks.delete(pane);
    for (const stream of streams.values()) drop(stream, "the pane's port closed");
    streams.clear();
  });
  port.start();
}

parentPort.on("message", (ev) => {
  const m = ev.data as { type?: string; pane?: number } | null;
  if (m && m.type === "pane" && typeof m.pane === "number" && ev.ports.length > 0) attachPane(m.pane, ev.ports[0]);
});
parentPort.postMessage({ type: "ready", pid: process.pid });

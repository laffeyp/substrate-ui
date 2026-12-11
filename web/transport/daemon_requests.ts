// The renderer's one door to the daemon. Every request and stream the window opens outside
// `client.ts` goes through these two functions; ESLint's `no-restricted-globals` forbids `fetch` and
// `EventSource` everywhere else under web/ (sprint 693: daemon.ts too; outside Electron it calls `browserFetch` and
// `browserEvents` in client.ts, the one module that names them).
//
// Sprint 690: in the Electron shell `daemonFetch` runs in the window's host over the window-level port
// (web/transport/window_link.ts) and returns a `Response` built from the host's answer; the 24 call sites read it as they read
// `fetch`'s. Outside Electron (the browser harnesses, `vm_smoke`) it stays `fetch`.
//
// Sprint 691: in the Electron shell `daemonEvents` returns a `WindowEventSource`, an object that does what an
// `EventSource` does for its callers (the two file watches and the sign-in card's pty stream), fed by a stream the window
// host opens for it over the same port. Outside Electron it is `new EventSource`.

import { browserEvents, browserFetch } from "./substrate_client";
import { inElectronShell, openWindowEvents, windowFetch, type WindowEvent } from "./window_link";

export function daemonFetch(input: string, init?: RequestInit): Promise<Response> {
  return inElectronShell() ? windowFetch(input, init) : browserFetch(input, init);
}

/** What an `EventSource` waits before it reconnects when the server named no `retry`: Chromium's 3000 ms (the standard
 *  leaves the value to the browser, "a few seconds"; `EventSource.cpp`'s `default_reconnect_delay`). */
export const DEFAULT_RECONNECT_MS = 3000;

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 2;

type Handler = ((this: WindowEventSource, ev: Event) => unknown) | null;

/** An `EventSource` over the window's link to its host, as the WHATWG HTML standard describes it (section 9.2, "Server-sent
 *  events"). What it does, and what the parity test (harness/daemon_events_parity.ts) holds equal to a real `EventSource`:
 *    - `readyState` is `CONNECTING` (0) until the host reports the response head, then `OPEN` (1), then `CLOSED` (2) after
 *      `close()` or an answer the browser does not reconnect after;
 *    - an `open` event when the head arrives; a `message` event for an event with no `event` field and a named event for
 *      one with it, each a `MessageEvent` with `data` (the lines of its `data` fields joined with LF), `lastEventId` and
 *      `origin`; an event with no `data` line is not dispatched; `onopen`, `onmessage` and `onerror` are the handler
 *      attributes of the events of those names;
 *    - when the stream ends without an answer the browser fails on (the socket closes, the connect fails), an `error`
 *      event fires, `readyState` goes back to `CONNECTING`, and after the server's `retry` milliseconds, or 3000, the
 *      stream is opened again with the last event ID as `Last-Event-ID`; the callers rely on this for the watches, which
 *      the daemon ends only by closing the connection;
 *    - an answer that is not 200 with a `text/event-stream` content type fires `error` and closes for good;
 *    - `close()` ends the stream, stops a reconnect and silences the object: no event is dispatched after it, including the
 *      rest of a batch of events a handler was being called for.
 *  Differences, each the engine's: `withCredentials` is false and cross-origin URLs are refused; the handler attributes are
 *  registered as listeners when the object is made, so one set after another listener was added runs first. */
export class WindowEventSource extends EventTarget {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSED = CLOSED;
  readonly CONNECTING = CONNECTING;
  readonly OPEN = OPEN;
  readonly CLOSED = CLOSED;

  readonly url: string;
  readonly withCredentials = false;
  onopen: Handler = null;
  onmessage: ((this: WindowEventSource, ev: MessageEvent) => unknown) | null = null;
  onerror: Handler = null;

  private state = CONNECTING;
  private readonly path: string;
  private readonly origin: string;
  private lastEventId = "";
  private reconnectMs = DEFAULT_RECONNECT_MS;
  private cancelStream: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string) {
    super();
    const base = typeof location !== "undefined" ? location.href : "http://localhost/";
    let resolved: URL;
    try { resolved = new URL(url, base); } catch { throw new DOMException(`${url} cannot be parsed as a URL`, "SyntaxError"); }
    if (resolved.origin !== new URL(base).origin) throw new TypeError(`${resolved.href} is not on the page's origin`);
    this.url = resolved.href;
    this.origin = resolved.origin;
    this.path = resolved.pathname + resolved.search;
    this.addEventListener("open", (ev) => this.onopen?.call(this, ev));
    this.addEventListener("message", (ev) => this.onmessage?.call(this, ev as MessageEvent));
    this.addEventListener("error", (ev) => this.onerror?.call(this, ev));
    this.connect();
  }

  get readyState(): number { return this.state; }

  close(): void {
    this.state = CLOSED;
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    const cancel = this.cancelStream;
    this.cancelStream = null;
    cancel?.();
  }

  private connect(): void {
    this.cancelStream = openWindowEvents(this.path, this.lastEventId, {
      onOpen: () => {
        if (this.state === CLOSED) return;
        this.state = OPEN;
        this.dispatchEvent(new Event("open"));
      },
      onEvents: (events) => { for (const event of events) { if (this.state === CLOSED) return; this.deliver(event); } },
      onRetry: (ms) => { if (this.state !== CLOSED) this.reconnectMs = ms; },
      onId: (id) => { if (this.state !== CLOSED) this.lastEventId = id; },
      onEnded: (fatal) => {
        this.cancelStream = null;
        if (this.state === CLOSED) return;
        if (fatal) {
          this.state = CLOSED;
          this.dispatchEvent(new Event("error"));
          return;
        }
        // The connection ended with no answer the browser fails on: it tells the page, then opens the stream again.
        this.state = CONNECTING;
        this.dispatchEvent(new Event("error"));
        if (this.state !== CONNECTING) return; // a handler closed it
        this.timer = setTimeout(() => {
          this.timer = null;
          if (this.state === CONNECTING) this.connect();
        }, this.reconnectMs);
      },
    });
  }

  private deliver(event: WindowEvent): void {
    this.lastEventId = event.lastEventId;
    this.dispatchEvent(new MessageEvent(event.type, { data: event.data, lastEventId: event.lastEventId, origin: this.origin }));
  }
}

export function daemonEvents(url: string): EventSource {
  return inElectronShell() ? (new WindowEventSource(url) as unknown as EventSource) : browserEvents(url);
}

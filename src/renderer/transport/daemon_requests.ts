// The renderer's one door to the daemon. Every request and stream the window opens goes through
// these two functions; ESLint's `no-restricted-globals` forbids `fetch` and `EventSource`
// everywhere under src/renderer/ (the window's CSP, `connect-src 'none'`, refuses both at run
// time).
//
// Sprint 690: `daemonFetch` runs in the window's host over the window-level port
// (src/renderer/transport/window_link.ts) and returns a `Response` built from the host's answer;
// the 24 call sites read it as they read `fetch`'s.
//
// Sprint 691: `daemonEvents` returns a `WindowEventSource`, an object that does what an
// `EventSource` does for its callers (the two file watches and the sign-in card's pty stream), fed
// by a stream the window host opens for it over the same port.

import { openWindowEvents, windowFetch, type WindowEvent } from "./window_link";

export function daemonFetch(input: string, init?: RequestInit): Promise<Response> {
  return windowFetch(input, init);
}

export const DEFAULT_RECONNECT_MS = 3000;

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 2;

type Handler = ((this: WindowEventSource, ev: Event) => unknown) | null;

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
    try {
      resolved = new URL(url, base);
    } catch {
      throw new DOMException(`${url} cannot be parsed as a URL`, "SyntaxError");
    }
    if (resolved.origin !== new URL(base).origin)
      throw new TypeError(`${resolved.href} is not on the page's origin`);
    this.url = resolved.href;
    this.origin = resolved.origin;
    this.path = resolved.pathname + resolved.search;
    this.addEventListener("open", (ev) => this.onopen?.call(this, ev));
    this.addEventListener("message", (ev) => this.onmessage?.call(this, ev as MessageEvent));
    this.addEventListener("error", (ev) => this.onerror?.call(this, ev));
    this.connect();
  }

  get readyState(): number {
    return this.state;
  }

  close(): void {
    this.state = CLOSED;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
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
      onEvents: (events) => {
        for (const event of events) {
          if (this.state === CLOSED) return;
          this.deliver(event);
        }
      },
      onRetry: (ms) => {
        if (this.state !== CLOSED) this.reconnectMs = ms;
      },
      onId: (id) => {
        if (this.state !== CLOSED) this.lastEventId = id;
      },
      onEnded: (fatal) => {
        this.cancelStream = null;
        if (this.state === CLOSED) return;
        if (fatal) {
          this.state = CLOSED;
          this.dispatchEvent(new Event("error"));
          return;
        }
        this.state = CONNECTING;
        this.dispatchEvent(new Event("error"));
        if (this.state !== CONNECTING) return;
        this.timer = setTimeout(() => {
          this.timer = null;
          if (this.state === CONNECTING) this.connect();
        }, this.reconnectMs);
      },
    });
  }

  private deliver(event: WindowEvent): void {
    this.lastEventId = event.lastEventId;
    this.dispatchEvent(
      new MessageEvent(event.type, {
        data: event.data,
        lastEventId: event.lastEventId,
        origin: this.origin,
      }),
    );
  }
}

export function daemonEvents(url: string): EventSource {
  return new WindowEventSource(url) as unknown as EventSource;
}

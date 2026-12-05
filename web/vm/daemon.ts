// The renderer's one door to the daemon. Every request and stream the window opens outside
// `client.ts` goes through these two functions; ESLint's `no-restricted-globals` forbids `fetch` and
// `EventSource` everywhere else under web/. `daemonEvents` passes straight through to today's transport.
//
// Sprint 690: in the Electron shell `daemonFetch` runs in the window's host over the window-level port
// (web/vm/window_link.ts) and returns a `Response` built from the host's answer; the 24 call sites read it as they read
// `fetch`'s. Outside Electron (the browser harnesses, `vm_smoke`) it stays `fetch`.

import { inElectronShell, windowFetch } from "./window_link";

export function daemonFetch(input: string, init?: RequestInit): Promise<Response> {
  return inElectronShell() ? windowFetch(input, init) : fetch(input, init);
}

export function daemonEvents(url: string): EventSource {
  return new EventSource(url);
}

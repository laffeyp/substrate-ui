// The renderer's one door to the daemon. Every request and stream the window opens outside
// `client.ts` goes through these two functions; ESLint's `no-restricted-globals` forbids `fetch` and
// `EventSource` everywhere else under web/. Both pass straight through to today's transport.

export function daemonFetch(input: string, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}

export function daemonEvents(url: string): EventSource {
  return new EventSource(url);
}

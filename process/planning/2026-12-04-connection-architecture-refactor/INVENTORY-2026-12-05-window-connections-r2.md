# Every connection the window opens, and who opens it: round 2

2026-12-05, milestone 1 (card 694). Round 1 is `INVENTORY-2026-12-05-window-connections.md` (card 665, built from `d6c3aa4`), which stays as it was. This round is built from `c4dbb4a9` on branch `connection-refactor`, after cards 687 to 709.

## The count

The same commands as round 1, run from `substrate-ui/`, give the same 58 call sites:

| Pattern | Sites | Rows | Owner in round 1 | Owner now |
|---|---|---|---|---|
| `daemonFetch(` | 24 | D01–D24 | the page (`fetch`) | the window's host, on the window link (cards 689, 690) |
| `daemonEvents(` | 3 | E01–E03 | the page (`EventSource`) | the window's host, on the window link; reconnect in the page (card 691) |
| `this.client.fetchJson` | 29 | C01–C29 | the page (`fetch`) | the window's host, on the pane's link (card 688) |
| `this.client.streamRecord` and `streamRecordByPath` | 2 | S01, S02 | the page (`EventSource`) | the window's host, on the pane's link (cards 681, 687) |
| Total | 58 | 58 | | every row: the window's host |

No call site moved or was added; each row's caller is the one round 1 names. What changed is the transport under them.

## The transport lines

Round 1's four lines T01 to T04 were the only places a request left the page. Now:

- In Electron, `web/vm/electron_client.ts` (pane links) and `web/vm/window_link.ts` (the window link) post messages on `MessagePort`s to the window's host (`electron/window_host/main.ts`), which runs each request through `electron/window_host/requests.ts` over `daemon.sock`. The page sends nothing over the network.
- `web/vm/client.ts` lines 46, 51, 68 and 117 are the only `fetch` and `EventSource` left under `web/`. They run only outside Electron (`vm_smoke.ts`, the axis-A harness), through `BrowserSubstrateClient`, `browserFetch` and `browserEvents`. Lint forbids the two names in every other module (card 693).
- The page's policy is `connect-src 'none'` (card 693). `harness/shakeout/csp_holds.ts` plants fetch, EventSource, XHR, WebSocket and sendBeacon; each is refused.

## What holds for every row

Round 1 said no request had a deadline and none was cancelled. Now:

- Every request has a deadline from its route family (`web/vm/route_family.ts`, card 692): 30 s for the control families, 120 s for files, diff and records, 30 s for a stream to open. The turn POST and `/language` have none; the turn ends them, or the pane's close, or the host's stop.
- A pane's close cancels its reads and streams; a POST that ends or changes a session completes (card 692). A window's close cancels everything its host held, and main writes `REQUEST_CANCELLED` (`window_closed`) for each (card 697).
- A timeout or cancel writes `REQUEST_TIMED_OUT` or `REQUEST_CANCELLED` with `pane_id` or `window_id` (cards 692, 696).
- The host keeps three pools (card 675): 16 keep-alive sockets for short requests, an uncapped pool for held requests, and one connection per stream.

## The gates that load these rows

Every load gate in `gates:electron` reads requests at the client boundary and at the daemon's socket, never on the page network (cards 695, 704, 706, 707, 708), runs under the shipped policy (card 706), and fails on any request left without an answer or ended by its deadline (card 707). Round 1's gate column stands, with each gate now in the chain.

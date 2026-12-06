# Every connection the window opens, and who opens it: round 3

2026-12-06, after stage 5 (cards 712–719). Rounds 1 (`INVENTORY-2026-12-05-window-connections.md`) and 2 (`-r2.md`) stay as they were. Built from `5ed6874f`.

The 58 call sites are unchanged (same commands as round 1). Their transport is round 2's: every row leaves the page on a port to the window's host. What changed is where the host sends some of them.

| Rows | Route family | Owner after stage 5 |
|---|---|---|
| D-rows for `/files`, `/files/list`, `/files/find`, `/file` (GET, PUT), `/lines`, `/bytes`, `/diff`, `/search`, `/search/replace` | files, diff | the service host (`electron/service_host/files.ts`, `listing.ts`, `git.ts`, `search.ts` in a worker, `write.ts`); the window host forwards by `MOVED_REQUESTS`; refusals, faults and inputs the host cannot answer as Python does go to the daemon unchanged; a save's record entry is appended by the daemon (`POST /file/written`) |
| E-rows for the two file watches | files | the service host, one `fs.watch` per workspace shared by every window, with a 500 ms walk floor (`MOVED_STREAMS`) |
| The sign-in pty stream, stdin, start, close | cli | the daemon (stage 6 dropped: BLACKBOARD 2026-12-05) |
| Every other D, C and S row | session, workspace, models, records, language and the rest | the daemon, through the window host |

The language route (`GET /language`) stays a daemon request; the daemon computes records over 500,000 bytes in a child process (card 722).

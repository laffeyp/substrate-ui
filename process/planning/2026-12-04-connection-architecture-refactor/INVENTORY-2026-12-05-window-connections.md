# Every connection the window opens, and the gate that loads it

2026-12-05. Card 665. Built from the code at `d6c3aa4` on branch `connection-refactor`: `web/vm/daemon.ts`, `web/vm/client.ts`, `web/vm/session_controller.ts` (read to line 2157; the rest holds row builders and helpers, no client call), `web/app/editor/{FileTree,Centre,Search,LinesView,BytesView,QuickOpen,links}`, `web/reveal.ts`, `web/reveal/transcript/AuthPromptCard.tsx`, `web/app/App.tsx` (the callers), `electron/main.ts`. The design paper and the sequence were read after the code and only compared against it (section "Where the documents and the code disagree"). Durations are the ones the BLACKBOARD and the cards record, or a constant in the code; nothing was measured here, because the card allows read-only commands.

## The count

Call sites at the card's start, by grep over `web/` and `electron/` (tests excluded, the definitions in `daemon.ts` and `client.ts` excluded):

| Pattern | Sites | Rows |
|---|---|---|
| `daemonFetch(` | 24 | D01–D24 |
| `daemonEvents(` | 3 | E01–E03 |
| `this.client.fetchJson` (all in `session_controller.ts`; none elsewhere under `web/`) | 29 | C01–C29 |
| `this.client.streamRecord` and `streamRecordByPath` | 2 | S01, S02 |
| Total | 58 | 58 |

The four transport lines (`client.ts:56` `fetch`, `client.ts:105` `EventSource`, `daemon.ts:6`, `daemon.ts:10`) are the only places a request leaves the page; they are rows T01–T04 and are not counted above. Main's own and the page's own loads are rows M01–M03 and P01–P02.

The commands that give the counts, run from `substrate-ui/` in bash:

```
grep -rE 'daemonFetch\(' web electron --include='*.ts' --include='*.tsx' | grep -v __tests__ | grep -v 'web/vm/daemon.ts' | wc -l      # 24
grep -rE 'daemonEvents\(' web electron --include='*.ts' --include='*.tsx' | grep -v __tests__ | grep -v 'web/vm/daemon.ts' | wc -l     # 3
grep -c 'this.client.fetchJson' web/vm/session_controller.ts                                                                         # 29
grep -c 'this.client.streamRecord' web/vm/session_controller.ts                                                                      # 2
```

## What holds for every row

- No request has a deadline and none is cancelled. There is no `AbortController` or `AbortSignal` anywhere under `web/` outside tests. `FetchOpts.timeoutMs` is declared at `client.ts:17` ("Abort after this many ms ... default 30 s") and `BrowserSubstrateClient.fetchJson` (`client.ts:45-84`) never reads it: it calls `fetch(url, init)` with no signal. A pane that closes leaves its requests pending until the daemon answers.
- Chromium's pool is six connections per origin, and every window shares it (`electron/main.ts:727`, no `partition`). A stream holds one for as long as it is open. A request holds one until the daemon answers.
- The daemon is a `ThreadingHTTPServer` (`server.py:47`, `:275`), one thread per connection, with `log_message` silenced (`:4330`): the daemon does not queue; the window's pool does.
- Gate column. "657" is `harness/shakeout/connection_budget.ts` as committed at `d620870` (built): six streaming session panes, two editors, a seventh session. It watches only URLs under `<origin>/api/` (`watchNetwork`), so a request to any other path is invisible to it. Its streaming turns are started from the Node process (`api.post(.../turn)`), not from the window. "664" is the card that repeats 657's drivers in four windows. "663" is the language gate, "666" main under a signal flood, "667" the drawing thread. 663, 664, 666 and 667 are cards; none is built. The gates in `gates:electron` that touch these routes (the `editor_*`, `controls_mid_session`, `delegate_pane`, `electron_deeplink`, `cli_login_signals` and `escape_*` families) run on an idle app and do not count. "Gap" names the card that fills the row; a round-2 file is written beside the original.

## Window boot and pane spawn (the loaders)

Not call sites of their own; they are the triggers of C01, C02, C06 and C09.

- Window open: `web/reveal.ts:57-60` fires C01, C02, C06, C09 once, and C18 if the URL carries `?session=` (`:64-67`). Four to five requests per window, before any stream exists.
- New pane: `App.tsx:279-281` (`newPane`) fires C01, C09, C06. Three per pane.
- Records page open: `App.tsx:1119-1120` fires C02 and C06 again, every time.

## Rows

Columns: trigger; lifetime and bound; open at once as pane / window / total; stage that moves it (sequence r4); owner after the refactor (design paper r3, "Process responsibilities"); the gate that loads it with other connections busy; the gap card. "HR" is the window host, "SR" the service host, "daemon" the Python daemon, which keeps the route. Where a file or pty request moves, the window host holds the pane's connection and the service host does the work.

### `daemonFetch`

| Row | Site | Trigger | Lifetime, bound | Open at once | Stage | Owner after | Gate under load | Gap |
|---|---|---|---|---|---|---|---|---|
| D01 | `FileTree.tsx:67` GET `/files?dir=` | tree mount (root); a folder first opened or revealed; every folder already read, all at once, on each watch message (`:93-96`) | short; one folder; no client bound on entries | pane 1 + folders asked, in a burst per watch message / sum / sum | 4, 5 | HR, SR | 657 `tree lists the workspace` (mount only; one watch message) | 669 for the per-message burst |
| D02 | `FileTree.tsx:74` GET `/diff` | tree mount; each watch message | short; a git diff of the workspace; no client bound | 1 per message, not guarded against one already in flight / sum / sum | 4, 5 | HR, SR | 657 (mount) | 669 |
| D03 | `FileTree.tsx:113` GET `/files/find` | ⌥⌘F; each query change after 150 ms (`FIND_SETTLE_MS`) | short; server marks `truncated`; an earlier answer is ignored (`live`), not cancelled | 1 per typing pause / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D04 | `Centre.tsx:595` PUT `/file` (`writeBuffer`) | a search replace on a file open as a buffer | short; sequential per file | 1 per file, sequential / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D05 | `Centre.tsx:634` PUT `/file` (`saveForSend`) | every turn send with unsaved buffers; awaited before the turn POST (`session_controller.ts:859-861`) | short per file, sequential; delays the turn | 1 per unsaved file, sequential / sum / sum | 4, 5 | HR, SR | none (657's extra-session turn has no unsaved buffer) | 657 r2 |
| D06 | `Centre.tsx:861` GET `/file?as=latin-1` | active tab change; session change; **every change of the pane's `writeCount`** (every `ToolResult` and `FileWritten`, `:725`, effect deps `:956`); reload | short; whole file text; `too_large` flag; no abort when the effect cleans up | 1 per render that changes `writeCount`; no guard / sum / sum | 4, 5 | HR, SR | 657 `open save_me.txt`, `open big.txt` (tab change only; 657's turns write nothing until they end) | 669 for the write-rate trigger |
| D07 | `Centre.tsx:862` GET `/diff?path=` | same effect as D06 | short; git diff of one file | as D06 | 4, 5 | HR, SR | 657 (tab change only) | 669 |
| D08 | `Centre.tsx:994` PUT `/file` (`save`) | ⌘S, the menu, a history step | short; one per command; 409 on a stale hash | 1 / sum / sum | 4, 5 | HR, SR | 657 `type and save lands on disk` | none |
| D09 | `Search.tsx:83` POST `/search` | query or option change after 200 ms; a buffer edit after 200 ms; **each watch message** after 200 ms (`:99-111`) | short; server marks `truncated`; stale answer ignored (`asked`) | 1 per settled trigger / sum / sum | 4, 5 | HR, SR | 657 `search settles` (one typed query) | 669 for the watch- and edit-triggered re-runs |
| D10 | `Search.tsx:145` POST `/search/replace` | "all", a file's ↵, a match's ↵ | short; plans every file's new text | 1 / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D11 | `Search.tsx:155` PUT `/file` per planned file | after D10, one file at a time | short each; N files sequential | 1 / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D12 | `Search.tsx:171` PUT `/file` per undone file | "undo replace", one file at a time | short each; N sequential | 1 / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D13 | `LinesView.tsx:84` GET `/lines` | the rows in sight need a page not held; `PAGE` = 1000 lines (`:19`) | short; 1000 lines; at most `KEEP` = 64 pages held | pages in sight, 1 to 3 / sum / sum | 4, 5 | HR, SR | 657 loads the route through a page `fetch` of the same URL; the view is unreachable from 657's files (its own note, BLACKBOARD 2026-12-05) | 657 r2 |
| D14 | `LinesView.tsx:177` GET `/bytes` (`LineReader`) | rows in sight past what is read of a long line; `REST_PIECE` = 256 KiB (`:23`) | short; one piece in flight (`got.busy`) | 1 / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D15 | `QuickOpen.tsx:56` GET `/files/list` | each ⌘P open | one answer holding every file of the workspace; no client bound | 1 per open / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D16 | `QuickOpen.tsx:57` GET `/diff` | each ⌘P open | as D02 | 1 per open / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D17 | `links.ts:56` GET `/file` | ⌘-click on a link in code, a click in rendered Markdown | short; whole file | 1 per click / sum / sum | 4, 5 | HR, SR | none | 657 r2 |
| D18 | `BytesView.tsx:124` GET `/bytes` | chunks in sight not held; `CHUNK` = 64 KiB, `KEEP` = 64 (`:27-28`) | short; 64 KiB | chunks in sight, 1 to 3 / sum / sum | 4, 5 | HR, SR | 657 loads the route by page `fetch` of the same URL (the view is unreachable, as D13) | 657 r2 |
| D19 | `reveal.ts:125` GET `/api/session/<id>` | a `substrate://session/` deep link | short; the manifest | 1 per link / 1 / sum | 4 | HR, daemon | none (`electron_deeplink` runs idle) | 672 |
| D20 | `AuthPromptCard.tsx:104` POST `/api/cli/<cli>/pty/start` | the sign-in card mounts | short; starts a child process | 1 per card / sum / sum | 4, 6 | HR, SR | none | 671 |
| D21 | `AuthPromptCard.tsx:130` GET `/api/cli/<cli>/status` | the pty's `exit` event | short; runs the CLI's status probe | 1 / sum / sum | 4, 6 | HR, SR | none | 671 |
| D22 | `AuthPromptCard.tsx:154` POST `.../pty/close/<sid>` | the card unmounts | short | 1 / sum / sum | 4, 6 | HR, SR | none | 671 |
| D23 | `AuthPromptCard.tsx:171` POST `.../pty/stdin/<sid>` | **each keystroke** in the card | short each; not serialized, so a fast typist has several in flight | unbounded by keys typed / sum / sum | 4, 6 | HR, SR | none | 671 |
| D24 | `AuthPromptCard.tsx:179` POST `.../pty/close/<sid>` | the card's cancel | short | 1 / sum / sum | 4, 6 | HR, SR | none | 671 |

### `daemonEvents`

| Row | Site | Trigger | Lifetime, bound | Open at once | Stage | Owner after | Gate under load | Gap |
|---|---|---|---|---|---|---|---|---|
| E01 | `FileTree.tsx:92` `/files/watch` | the tree mounts (an editor is open on the pane's session) | long; until the editor view closes; no reconnect code beyond `EventSource`'s own retry | 1 per editor pane / panes with an editor / sum | 4, 5 | HR, SR (one `fs.watch` per workspace, shared) | 657 `the watch stream opens` and the 5-pane failure (it holds both watch streams) | none |
| E02 | `Search.tsx:108` `/files/watch` | the search tab mounts | long; until the tab unmounts; a second watch beside E01 | 1 per mounted search tab / as E01 / sum | 4, 5 | HR, SR | 657 (opened by its search step) | none |
| E03 | `AuthPromptCard.tsx:111` `.../pty/stream/<sid>` | after D20 answers | long; until the CLI exits or the card unmounts; one frame per pty read | 1 per card / sum / sum | 4, 6 | HR, SR | none | 671 |

### `SubstrateClient.fetchJson` (all in `session_controller.ts`)

| Row | Site | Trigger | Lifetime, bound | Open at once | Stage | Owner after | Gate under load | Gap |
|---|---|---|---|---|---|---|---|---|
| C01 | `:382` GET `/api/models` (`loadDriverRoster`) | window boot; each new pane | short; the roster (Ollama tags, CLIs on `PATH`) | 1 per pane spawn / sum / sum | 4, 8 | HR, SR (discovery) | 657 (the panes' spawn; the seventh was caught pending) | none |
| C02 | `:431` GET `/api/session` (`loadLiveSessions`) | window boot; each Records page open; `/list` | short to slow; lists every session of the catalog (main.ts's own comment counts ~3000) | 1 per trigger / sum / sum | 4 | HR, daemon | none (657 never opens the Records page; boot runs before a stream exists) | 672 |
| C03 | `:447` GET `/api/records/<name>/topology_graph` | attach; the first `SessionStarted` while the graph is null (`:1849`, once per `SessionStarted` frame replayed before the first answer lands) | 0.42 s on the dev record after card 649 (BLACKBOARD 2026-12-05) | 1 per pane at attach, more on a replay holding several `SessionStarted` / sum / sum | 4 | HR, daemon | 657 (attach; 6 of 6 caught pending) | none |
| C04 | `:503` GET `/api/assays` | Assay page open | short; the machine's assays | 1 / 1 / sum | 4 | HR, daemon | none | 672 |
| C05 | `:512` GET `/api/assay/<name>` | an assay row opened | short; one report | 1 / 1 / sum | 4 | HR, daemon | none | 672 |
| C06 | `:520` GET `/api/workspaces` | window boot; each new pane; each Records page open | short; recents list | 1 per trigger / sum / sum | 4 | HR, daemon | 657 (pane spawn) | none |
| C07 | `:539` POST `/api/workspaces` | "choose folder", add workspace, `App.tsx:316,381` | short; classifies the folder | 1 / sum / sum | 4 | HR, daemon | none | 672 |
| C08 | `:569` GET `/api/sessions/by-workspace` | a picker row expanded (`App.tsx:478`); Records page rows and "more" | short; 5 rows or one page | 1 per expanded row / sum / sum | 4 | HR, daemon | none | 672 |
| C09 | `:579` GET `/api/bundles` | window boot; each new pane | short | 1 per pane spawn / sum / sum | 4 | HR, daemon | 657 (pane spawn) | none |
| C10 | `:637` POST `/api/session` (`openSession`) | a first message in an unbound pane; the picker's "start" | short to slow; creates a session and its record | 1 / sum / sum | 4 | HR, daemon | none (657 creates its sessions from Node) | 672 |
| C11 | `:702` GET `/tasks` (`refreshTasks`) | each `bash*` `ToolResult` (`:2040`), each `BackgroundTaskEnded` (`:2113`), after a stop; re-arms every 3 s while a task runs | short; no in-flight guard, so one per bash result | a chain per pane plus one per trigger / sum / sum | 4, 7 | HR (fold; no request) | none (657's bash result lands at turn end, after the gate ends) | 670 |
| C12 | `:720` GET `/runs` (`refreshRuns`) | attach; `TopologyRunStarted`, `TopologyRunEnded`; `/run`; after a stop; re-arms every 2 s while a run runs | short | a chain per pane plus one per trigger / sum / sum | 4, 7 | HR (fold) | 657 for the attach call only; the 2 s chain and the run events are never driven | 670 |
| C13 | `:738` GET `/children` (`refreshChildren`) | a `delegate` `ToolCall` made within 60 s (`:1951`), its `ToolResult` (`:2024-2028`); re-arms **every 500 ms** while a delegate call is open | short | a chain per pane plus one per trigger / sum / sum | 4, 7 | HR (fold) | none | 670 |
| C14 | `:758` POST `/runs/<id>/stop` | `/run stop` | short | 1 / sum / sum | 4 | HR, daemon | none | 670 |
| C15 | `:801` GET `/language` | attach; each `Returned` and `Park` (`:2074`); the lens opened (`MetaView.tsx:44`); `/language open`; debounced 200 ms; no in-flight guard, only a stale-answer discard (`languageRequest`) | 128.5 s on a 370 MB record, 234.8 s on 559 MB (card 663, from the 2026-11-29 and 2026-12-02 measurements; not re-measured here); the daemon shares one computation per (session, record size) (card 648), so a record that grew is a new flight | one per pane at attach; one more per turn that ends during a computation / sum / sum | 4, 7 | HR (fold over `LanguageProfile` frames) | 657 for a small record (5 of 6 caught pending); 663 for the large record, switch on and off | 663 r2 for the second request during a computation and the lens-open trigger |
| C16 | `:815` POST `/tasks/<id>/stop` | the activity line's "stop" | short | 1 / sum / sum | 4 | HR, daemon | none | 670 |
| C17 | `:869` POST `/turn` (`sendTurn`) | each message sent from the input bar, the slash commands `/dellm` and `//`, a queued message | **long: the daemon answers when the turn parks** (`server.py:4906-4911`, `turn_sync` at `:5081`; the controller's own note at `session_controller.ts:290`). A turn of five minutes holds the connection for five minutes. A message queued behind a running turn holds a second one, waiting on the session's lock | 1 per running turn plus 1 per queued message / sum / sum | 4 | HR, daemon | 657 sends one short turn from the window (the seventh session). Its six streaming turns are started from Node, so the held POST is never in the pool | 657 r2 |
| C18 | `:985` GET `/api/session/<id>` (`attachExisting`) | a picker or Records pick; `?session=` at boot (`reveal.ts:67`); a child pane; a deep link | short; the manifest | 1 per attach / sum / sum | 4 | HR, daemon | 657 (attach of seven panes) | none |
| C19 | `:1076` POST `/end` | `/exit`, the end-session dialog, pane close (`App.tsx:391`) | short to 2 s; the controller then waits up to 2 s for `endedReason` | 1 / sum / sum | 4 | HR, daemon | none | 672 |
| C20 | `:1129` GET `/api/cli/<cli>/status` | picking a CLI driver in an unbound pane | short; runs the CLI's probe | 1 / sum / sum | 4, 6 | HR, SR | none | 671 |
| C21 | `:1190` POST `/api/validate` | Studio "validate" | short | 1 / 1 / sum | 4 | HR, daemon | none | 672 |
| C22 | `:1209` POST `/api/validate` | Studio "build", before C23 | short | 1 / 1 / sum | 4 | HR, daemon | none | 672 |
| C23 | `:1215` POST `/api/build` | Studio "build" | builds and launches a topology; the answer carries the run; duration not bounded by the client | 1 / 1 / sum | 4 | HR, daemon | none | 672 |
| C24 | `:1444` PATCH `/api/session/<id>` (`setControl`) | `/guidance`, `/length`, `/tone`, `/handoff`; the bar's pickers mid-session | short | 1 / sum / sum | 4 | HR, daemon | none (`controls_mid_session` runs idle) | 672 |
| C25 | `:1464` PATCH (`setLanguage`) | the lens header's switch | short | 1 / sum / sum | 4 | HR, daemon | 663 (turns the switch off under load) | none |
| C26 | `:1485` GET `/api/session/<id>` (`setThink`, read) | `/think` mid-session | short | 1 / sum / sum | 4 | HR, daemon | none | 672 |
| C27 | `:1492` PATCH (`setThink`, write) | after C26 | short | 1 / sum / sum | 4 | HR, daemon | none | 672 |
| C28 | `:1520` PATCH (`renameSession`) | `/name`, the top bar's rename | short | 1 / sum / sum | 4 | HR, daemon | none | 672 |
| C29 | `:1552` POST `/interrupt` | ^C, Esc, the end dialog (`Dialogs.tsx:185`) | short | 1 / sum / sum | 4 | HR, daemon | none (`escape_*` gates run idle) | 672 |

### Streams

| Row | Site | Trigger | Lifetime, bound | Open at once | Stage | Owner after | Gate under load | Gap |
|---|---|---|---|---|---|---|---|---|
| S01 | `session_controller.ts:961` `streamRecordByPath` | `attachRecordRoot`: File ▸ Open Record, a `substrate://record/` link, a run's pane (`attachRun`), `App.tsx:612,334` | long; until the pane switches record, closes, or the record's `end` event; a failure is retried by the controller after 1 s | 1 per pane (it replaces the pane's session stream) / panes / sum | 4, 9 (folded into the session stream route) | HR, daemon | none (651 captures it on an idle app) | 670 |
| S02 | `session_controller.ts:1620` `streamRecord` | `attachStream`: session open, attach, resume after an end, a reconnect 1 s after an error (`:1636-1645`) | long; until the record's `end` event or the pane closes; the old one is closed before the new one opens | 1 per pane / panes in the window / panes in the app | 4 | HR, daemon | 657 (6 panes, 7 with the extra), 664 (12) | 670 for the child panes a delegate or run opens |

### Transports (not counted)

| Row | Site | What passes through | Gate |
|---|---|---|---|
| T01 | `client.ts:56` `fetch` | every C row | as the rows |
| T02 | `client.ts:105` `new EventSource` | S01, S02 | as the rows |
| T03 | `daemon.ts:6` `fetch` | every D row | as the rows |
| T04 | `daemon.ts:10` `new EventSource` | E01–E03 | as the rows |

### Main and the page

| Row | Site | Trigger | Lifetime, bound | Open at once | Stage | Owner after | Gate under load | Gap |
|---|---|---|---|---|---|---|---|---|
| M01 | `main.ts:683` `http.get` `/` (`pollHealth`) | once per launch, after the port read-back (`:982`); retried every 200 ms (`HEALTH_POLL_MS`) up to 15 s (`HEALTH_TIMEOUT_MS`), 500 ms per attempt | bounded by those constants | 1 / 1 / 1 | 8 | SR reports to main | none can apply: it runs before any window or stream exists. 655 pins what a 200 means | none: the probe is a boot step with no load to apply (disagreement 2 below) |
| M02 | `main.ts:882` `loadURL("http://127.0.0.1:<port>/?atom-transcript=1&electron=1")`; also `:789` (reopen empty), `:791` and `:826` (`webContents.reload`) | each window open; a renderer crash reopen; the unresponsive-window reopen | the page, its module script and its stylesheet, from the daemon's origin, inside the shared pool | 1 per window, plus one per reload / sum / sum | 8 (`win.loadFile`) | main | 657 builds the window before it opens a stream; 664 opens its windows in sequence, with earlier windows' streams already held, and does not name the page's own load | 664 r2 |
| M03 | `main.ts:145-171` `readServerRecords` (every 250 ms and before every record checked), `:339-352` `native:signal(s)` write and check, `:62-105` the async write queue | every window signal; the timer | grows with `server.jsonl` and the signal rate; a synchronous open, `fstat`, read and close per call | 1 timer plus 1 per record / main / main | 8 | SR | 666 (card: signal flood, `server.jsonl` past 50 MB, event-loop delay) | none |
| P01 | `GET /`, `/assets/*.js`, `/assets/*.css` for the page | M02 | the page and its first chunks; no `/api/` path | per load | 8 | main (`loadFile`) | none; 657 and 664 watch `/api/` only | 664 r2 |
| P02 | the editor's grammar chunks: `Centre.tsx:23` imports `languages` from `@codemirror/language-data` (143 descriptions), and `lang.load()` (`:819`) is a dynamic import that fetches one chunk from the daemon's origin on a file's first open in that language | the first file of a language opened | one chunk; 120 files sit in `web/dist/assets` | 1 per language first used / sum / sum | 8 | main (chunks read from `file://`, no connection) | none: 657 opens `.txt` files, which have no grammar | 657 r2 |

### Main's other work that is not a request

- `main.ts:440-450` `probeShellPath` spawns a login shell at load, killed after 5 s; `spawnServer` awaits it. Runs before any window; no load can apply.
- `main.ts:592-652` the daemon's stdout and stderr pipes: one parse per line for `SERVER_LOSS_RE`. The daemon prints at startup and at shutdown (`log_message` silenced), so the volume is small.
- `main.ts:269-295` `checkLastBoot` reads the last 64 KiB of the prior launch's `main.jsonl` once at start (`S2_TAIL_BYTES`).

## Gaps and the card that fills each

| Gap | Rows | Card |
|---|---|---|
| The window's own turn POST holds a connection for the whole turn; 657 and 664 start their long turns from Node | C17 | 657 r2 |
| Editor families no gate drives under load: find, quick open, replace and undo, save before send, link follow, the real Lines and Bytes views, a grammar chunk | D03, D04, D05, D10–D18, P02 | 657 r2 |
| Request rate follows the session's write rate: a re-read per `writeCount` change, a folder and diff re-read per watch message, a search per watch message | D01, D02, D06, D07, D09, E01, E02 | 669 |
| Polls and fan-out: tasks, runs and children polls, delegate and run panes opening by session and by path | C11–C14, C16, S01, S02 | 670 |
| The sign-in card: a long stream, a request per keystroke, a status probe | D20–D24, E03, C20 | 671 |
| Controls and catalogs: the short requests the bars and pages make | C02, C04, C05, C07, C08, C10, C19, C21–C24, C26–C29, D19 | 672 |
| Closing a pane or window with requests in flight; no deadline | every row, tested on C15, C17 and a held file read | 673 |
| A second `/language` request during a computation, and the lens-open trigger | C15 | 663 r2 |
| A window opening while other windows hold streams: its page, module script, stylesheet and boot loaders | M02, P01 | 664 r2 |

Rows with a gate and no gap: D08, E01, E02 (at the load 657 drives), C01, C03, C06, C09, C18, C25, S02 (the session stream), M03.

Row count check: 24 + 3 + 29 + 2 = 58 call-site rows in the tables above, equal to the grep count. Plus 4 transport rows, 3 main rows and 2 page rows.

## Where the documents and the code disagree

1. **Three panes pass only because 657 starts the turns from Node.** The paper (section "Main finding") reports every step under 400 ms with three panes. The gate starts each streaming turn with `api.post(.../turn)` from the Node process (`connection_budget.ts`, `startStreams`). In the app, a person's message goes through `sendTurn`, whose `fetchJson` POST is answered only when the turn parks (`session_controller.ts:290` and `:869`; `server.py:5081`). So each running turn the window started holds a second connection beside its stream, and the same pool of six is full at three panes, not six. This is the largest gap the inventory found. Card 657 r2 and 664 r2's driver note carry it.
2. **`pollHealth` is a boot probe, not a liveness check.** The paper's process table lists "The daemon's liveness | main (`pollHealth`, `http.get`, `:683`)" and gives the service host the job of keeping it. The code polls once, until the first 200 (`main.ts:982`), then never again; a daemon that dies later is seen as the child's `exit` event (`:653`). A runtime liveness check is new behaviour in stage 8, and its health route has no gate on a saturated daemon. No card is written now, because the route does not exist yet; the stage-8 card that writes it carries one.
3. **`timeoutMs` is documented and not implemented in the window's client.** `client.ts:16` says the default is 30 s. `BrowserSubstrateClient.fetchJson` ignores the field. The paper's "each request carries a deadline and is cancelled when its pane or window closes" describes new behaviour, and nothing today fails when a request hangs. Card 673.
4. **Card 663 names three triggers for `/language`; the code has more and no guard.** The card cites attach, `:1069` and `:2074`. `refreshLanguage` is also called when the lens opens (`MetaView.tsx:44`) and by `/language open` (`session_controller.ts:1360`). `loadLanguage` has no in-flight guard: a `Returned` while a request is computing sends a second one, which the daemon computes separately once the record has grown (the single flight of card 648 is keyed by session and record size). Card 663 r2.
5. **Card 665 expects `fetchJson` sites "in `web/vm/session_controller.ts` and elsewhere".** There are 29, all in `session_controller.ts`; `harness/shakeout/lib/client.ts` has its own client and is not the window's.
6. **657's "Lines and Bytes reads" do not run the views.** The gate's own Rubber Duck Pass says `LinesView` and `BytesView` are unreachable from its files, and reads the routes with the same URLs through a page `fetch`. The routes are loaded; the views' paging triggers (D13, D14, D18) are not. Card 657 r2.
7. **657 and 664 watch `/api/` only.** `watchNetwork` filters on `${origin}/api/`. The page, its module script, its stylesheet and the editor's grammar chunks (P01, P02) can sit in the same queue and the gates cannot see them.
8. Minor: the paper and card 667 cite `drainBatch` at `session_controller.ts:1694`; the method is at `:1698`.

## What the inventory says about the paper's process table

Every row lands in a row of the table. Rows whose owner is "HR, daemon" are the window host making the request and the route staying on the daemon: sessions, turns, manifests, records, assays, bundles, workspaces, validate and build. The table has no row for them by name; "every short request to the daemon" covers them. Rows the paper moves out of the daemon: the file routes and the watch (D01–D18, E01, E02, to SR, stage 5); the pty routes (D20–D24, E03, C20, to SR, stage 6); model discovery (C01, to SR, stage 8); the four re-reads (C11, C12, C13, C15, to HR folds, stage 7). `topology_graph` (C03) is read by the window and not in the paper's four; it stays a daemon route.

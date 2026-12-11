# 8. Adversarial review of sections 00–07

*2026-12-10, worktree `modular-refactor` at `b25b6bc8` (the synthesis cites `b21e3042`). All eight files were read in full. The cited code was checked by direct read of the lines named, or of the enclosing function.*

## Verdict

The spine holds: every pane does show one record, the stream routes and attach paths are duplicated, and the workspace is a second store. Three load-bearing claims are wrong or overstated, though.

- **"The person is not a Producer" is false for the first message of every session.** On an empty record `turn_sync` calls `Runtime.run` with a `first_message` Producer that emits the person's `UserMessage` (`kernel: session/registry.py:1157–1170`, `session/topology.py:367–380`). Turn 0 carries a producer; later turns carry `producer: null`. The person's input has two encodings depending on the turn.
- **"A session is one run paused between turns" ignores ended sessions.** `turn_sync` resumes an ended session (`registry.py:1131–1136`, "an ended session still accepts turns"). The kernel itself says `RunFinalised` "is terminal and no event follows it" (`runtime.py:803–805`) and that a `Runtime` "produces one run record (single-use)". A resumed session's record holds several finalised runs. The kernel's Run noun and the registry's session disagree, and the paper adopts the registry's view without saying so.
- **Defect 1 names delegate children, and they are not followed by path.** `openSessionPane` attaches a child by id (`App.tsx:637`). Only runs, the open-record dialog and deep links use the by-path route.

The input taxonomy ("external event, cancel, or manifest edit") also misses the soft interrupt, which is an external event.

## Claims checked

| # | Claim (section) | Verdict |
|---|---|---|
| D1 | By-path stream: no cursor, no reconnect, ends as error; affects runs and delegate children (07) | PARTLY WRONG. Cursor `-1` (`attach.ts:181`), no `end` frame, `onError` only marks RECONNECTING: confirmed. Delegate children attach by id (`App.tsx:637`, `attachExisting`), so they are not affected. In the browser client the `EventSource` auto-retries the same `since_seq=-1` URL, so the by-path stream may replay the whole record on a loop rather than stop (`client.ts:110–131`; not run). |
| D2 | By-path stream stops at the first `RunFinalised` (07) | CONFIRMED (`routes_events.py:55–67`). Also: it sends a `RunFinalised` at or before `since_seq` anyway (line 61), so a cursor past an old end gets a stale final frame and closes. |
| D3 | `writeCount` counts every `ToolResult` and never `HarnessToolResult`; editor re-reads on it (07) | CONFIRMED (`stream_fold.ts:281`, `Centre.tsx:72`, `use_shown_file.ts:193`). The file watch (`FileTree.tsx:92`) re-reads the tree and diff, not the open file, so it does not cover the gap. |
| D4 | Controls reach the record as `SessionChanged` only at the next turn (07) | CONFIRMED by comment only (`routes_edit.py:160–162`, `188–189`; `registry.py:904`). The model step's write was not read. |
| D5 | `composite_of` means two things (07) | OVERSTATED. The manifest defines one meaning, a parent whose end cascades, and names the pair reviewer a "child sub-agent" (`registry.py:163–170`). The real fault is elsewhere: `applications.py:108–109` says ending "one cascades to the other", but `list_children`/`descendants` cascade parent to child only. |
| D6 | Two panes on one record open two streams; registry header says per session, code keys by pane (07) | CONFIRMED (`pane_registry.ts:5`, `42`, `51`). Worse than stated: `openSessionPane` dedups only on `childSid` and `openRunPanes` only on `runRoot` (`App.tsx:610`, `628`), so a child already open from the picker gets a second pane. |
| 1 | `build_envelope` at `bus.py:98` (01) | CONFIRMED |
| 2 | `append_at_rest` at `runtime.py:808`, "external event" at 819 (01) | CONFIRMED |
| 3 | `append_event` at `registry.py:954–993` (01) / `:940–990` (03) | WRONG lines in both; `def` is at 947. Claim itself confirmed. Also unstated: it refuses an ended session, so a save on an ended session is written off the record. |
| 4 | Eight projections bound at `record.py:1017–1024`, defined at the cited lines (02) | CONFIRMED, all nine line numbers |
| 5 | Five live Views at `views.py:24–100` (02) | CONFIRMED |
| 6 | `SessionRecord.turns()` at `session/record.py:132` (02) | CONFIRMED |
| 7 | `tail_seq` at `record_io.py:22`; `attachments.py:288` scans a whole record (01) | CONFIRMED |
| 8 | Polls at 3 s, 2 s, 500 ms; language 200 ms debounce (02) | CONFIRMED (`session_work.ts:32,50,72`; `language.ts:19–22`) |
| 9 | Row table has 25 entries (02) | CONFIRMED (`rows.ts:15–40`); `kind_disposition.ts` is 66 lines |
| 10 | `web/app/derive/` holds 36 modules (02) | CONFIRMED |
| 11 | `main.ts:72` "holds no reconnect" about record streams (01) | MISCITED. Line 72 describes the window's `events` op (file watches, pty), not the record stream. |
| 12 | Two `UserMessage` builders, `routes_turn.py:195`, `routes_agent.py:111` (03) | CONFIRMED. Section 3's table says `turn_sync` "builds a second `UserMessage`"; it is `routes_agent.py` that builds it. |
| 13 | `interrupt` "is not an event at all" (03) | WRONG for `tier=soft`. The soft tier records `InterruptRequested` on the record (`registry.py:1751–1764`; `routes_end.py:185–186`), and `interrupt_fragment_producer.py` fires on it. |
| 14 | Echo splice through shared `waitingEchoes` (03) | CONFIRMED (`turns.ts:27,66`; `rows_turn.ts:44–45`) |
| 15 | `beforeTurn` is a module-global setter (03) | CONFIRMED (`turns.ts:17–19`) |
| 16 | Composition used by one topology (04) | CONFIRMED: only `topologies/r3_codesynth` imports it; `assay/run.py` mentions it in a docstring only. |
| 17 | Session pauses on `pause_await_input(Returned)` (04) | CONFIRMED (`session/topology.py:14–15`), and finalises on `SessionEnded`. |
| 18 | `handler.py:196` names a missing route (04) | CONFIRMED. The same comment says composites go through `/api/session`, while the code sends them through `/api/topology/<name>/run` (`routes_topology.py:55`). |
| 19 | `MAX_PANES = 8` at `panes.ts:18`; enums at `App.tsx:1006–1008` (06) | CONFIRMED |
| 20 | `harnessFiles` reads eight dialects (05) | CONFIRMED (`follow.ts:42–56`) |
| 21 | `writeCount` reset at `attach.ts:96,152,204,250` (05) | CONFIRMED |
| 22 | `FileWritten` at `structs.py:157–164`, "no trigger subscribes" (05) | CONFIRMED |
| 23 | ~1,500 lines Python, ~2,800 TypeScript, 2,352-line harness (05, 07) | HARNESS CONFIRMED. `daemon/workspace/*.py` is 1,839 lines and `electron/service_host/*.ts` is 3,066; the round figures exclude files without saying which. |

## Attacks on the central claim

**Things that are not a Run, View, input or workspace.** Background tasks (`/tasks`, `app.tasks`, `BackgroundTaskEnded`) are processes in daemon memory with no record root; the paper lists them as "runs under a session" without asking whether they are Runs. The MCP channel (`routes_turn.py:239`) is a CLI model's tool call reaching a running step; section 3 tables it as an input, but the person plays no part in it. The sign-in pty, the workspace catalog (`/api/workspaces`), the assay report in `pane_registry.ts`, and the Studio and Records pages were not placed in the model. Section 6 admits the last two were not read.

**"The person is not a Producer."** No user, human or person producer kind exists in the kernel (`kernel/producer.py`; grep). But the first turn is written by the `first_message` Producer, and a session's run gets its first message the same way (`session/run.py:49`). The accurate claim: a person's turn is either a Producer's output (turn 0) or an external event (later turns), and the UI's `foldUserMessage` cannot tell which. The earlier review's error was smaller than section 1 says.

**"A session is one run."** True only until it ends. After `SessionEnded` the record holds `RunFinalised`, and the next turn resumes past it, which the kernel's own docstrings forbid. Defect 2 is a symptom of this contradiction, not just of a missing Follower noun. A model of "Run" that serves the UI needs segments, or the kernel must stop calling `RunFinalised` terminal.

**Are the duplicates one act?**
- The two stream routes differ in where they may look (`runs_dir()` and the sessions folder, 403 elsewhere). That is a security boundary, not noise. Section 4's "the only difference is how they find the root" contradicts section 1's table of four differences.
- Turn and end are not the same act with two kinds. End first hard-interrupts the running turn (`lifecycle.py:63–67`), cascades to descendants (`routes_end.py:52–60`), and fails on a fresh record (`FreshSessionRequiresUserMessage`).
- `openRunPanes` and `openSessionPane` differ in write permission and in loop versus single pane, which the paper records but then calls "the same five steps twice".
- "Whether the person may write" is not binary: interrupt accepts a `record_root` for a by-path descent (`routes_end.py:108`, `157`).

**The input taxonomy.** At least four routes put an external event on a record: turn, end, save, and soft interrupt. The paper counts three kernel entry points correctly but sorts the soft interrupt as a cancel.

## Contradictions between sections

- Section 1 (fact 3) and synthesis D1 say delegate children are followed by path; sections 4 and 6 show they attach by id.
- Section 4 says the stream routes differ only in lookup; section 1 lists four behavioural differences.
- Sections 1 and 3 cite `append_event` at different line ranges, both wrong.
- Section 1 says the kernel has "two writers"; section 3 says "three entry points". Both leave out the `first_message` Producer.
- Section 4's table says a session is "started by a person"; delegate children, run sessions and pair composites are sessions started by code.

## Not read

The bodies of `session/topology.py` beyond the cited ranges, `kernel/log/live.py`, `requests.ts`, `harness/file_service_parity.ts`, the `derive/` fold bodies, `PanesView.tsx`, `StudioPage.tsx`, `RecordsPage.tsx` and the service host beyond file sizes. Nothing was run; the browser-mode reconnect loop in D1 is inferred from `EventSource` semantics and the code, not observed.

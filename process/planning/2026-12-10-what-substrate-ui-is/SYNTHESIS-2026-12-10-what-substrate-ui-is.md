# 7. What substrate-ui is

*Synthesis of sections 1–6, 2026-12-10, branch `modular-refactor` at `b21e3042`, corrected by the adversarial review in `REVIEW-2026-12-10-what-substrate-ui-is.md`, which checked 29 claims against the code. Each claim below cites the section that supports it. The sections cite the code. Where a section read only headers or greps, the claim carries that limit, and the section says so.*

## The thing, in the kernel's terms

substrate-ui shows a tree of runs, takes a person's input into them, and keeps beside them a workspace that the runs and the person both write.

- **Every pane shows one record.** A session, a delegate child, a pair-coding composite, a session's run and a one-shot application are all a run with a record root. They differ in three ways only: who started the run, whether the person may write to it, and whether the UI finds the record by session id or by path (section 4). A session is one run on one record until it ends. Its TerminationPolicy returns `PAUSE_AWAIT_INPUT` after each turn, and `Runtime.resume` continues it (sections 1, 3, 4). `turn_sync` also resumes a session that has ended (`kernel: session/registry.py:1131–1136`), but the kernel says `RunFinalised` "is terminal and no event follows it" (`kernel/runtime.py:803–805`). A resumed session's record therefore holds several finalised runs. That breaks the kernel's own idea of a run (review, correction 2).
- **A bound pane is a View of exactly one record** (section 6). The controller's fold is the main View the UI draws. The code calls it a fold, a snapshot, rows and a transcript, never a View (section 2).
- **The person is not a Producer kind, and the person's input is written two ways.** A session's first message is written by the `first_message` Producer, which `turn_sync` starts on an empty record (`kernel: session/registry.py:1157–1170`). Every later input is an external event, appended with `producer: null` by `resume`, `inject_event` or `append_at_rest`. A soft interrupt is an external event too (`InterruptRequested`, `registry.py:1751–1764`). A hard interrupt cancels a Producer, and a control edits the manifest (sections 1, 3; review, corrections 1 and 4). A save is `FileWritten`, which the kernel calls "a file a view wrote". It is recorded, and no Trigger reacts to it (section 5). The earlier review's statement that the person is a Producer was right for the first message and wrong for the rest. No user or human Producer kind exists in the kernel.
- **The workspace is a second store, not a View of the record.** The record holds full file contents only for the person's writes. For a model's writes it holds tool arguments (section 5).
- **An unbound pane is a form.** It collects a session's initials and manifest fields: model, workspace, guidance, length and tone (section 6).

So the app is one structure: a View of a run, an input to a run, and the workspace the run acts on. It repeats for every run in the tree. Two parts of that sentence don't hold yet:

- **The tree is not repeated in the surface.** The registry holds each child's parent (`composite_of`). The window opens a child as a right split, forgets the parent, and stops at eight panes (section 6).
- **The layout repeats at two levels and the runs do not.** Window panes and editor groups share one grid (`Cell`, `Grid`), so the repetition the app does have is a repetition of layout (section 6).

## Nouns the vocabulary lacks

The code is hard to read in these places because the thing exists and the vocabulary has no word for it. Every level then names its own slice of it.

| Missing noun | What it is | How the code says it now |
|---|---|---|
| **External event** (an input) | an Event from outside the topology, with `producer: null` | the kernel has the phrase but no type. The registry says "turn", "append_event" and "interrupt". The daemon says "turn", "end", "file written", "mcp" and "patch". The controller says "send", "echo", "ack" and "before turn" (section 3). |
| **Parent link** | the edge from a run to the run that started it | `composite_of` in the registry, which also means "pair partner"; `app.runs` keyed by owner; `child_root` in one `ToolResult` (section 4) |
| **Workspace** | the folder both writers change | a kernel manifest field; `daemon/workspace/`, whose routes are all named `session_*`; no address of its own on the wire (section 5) |
| **Binding** | pointing a pane at one record | four routes, three pane fields (`unbound`, `runRoot`, `childSid`), two signal enums that record the route taken, not the thing bound (section 6) |
| **Follower** | reading a growing record from a cursor | kernel `attach`; two daemon routes; three SSE parsers; `StreamFold` (section 1) |

The kernel also has two kinds of nesting:

- The app uses one kind: a sibling record joined by a pointer (delegate children).
- The kernel's own composition, an inner run inside a Producer (`composition.py`), is used by one topology and has no UI (section 4).

The README's line "the kernel composes with itself" describes the second kind. The app is built on the first.

## The same thing written several times

These duplications come from the missing nouns. Each one is a single act that the code writes once per route by which it is reached.

| One act | Written as | Section |
|---|---|---|
| follow a record | `/api/session/<id>/events` and `/api/records/by-path/events`. Both call `api.attach`, and they disagree on resume, framing, keep-alive and how they end. | 1, 4 |
| bind a pane to a record | `attachExisting`, `attachRun` → `attachRecordRoot`, `attachRecordRoot` from the menu or a deep link, and `openSession` | 4, 6 |
| open a pane for a run in the tree | `openRunPanes` and `openSessionPane`, the same five steps twice (`App.tsx:606–622`, `625–638`) | 4, 6 |
| resume a session with an external event | the turn (`UserMessage`) and the end (`SessionEndRequested`), in two modules; two `UserMessage` builders (`routes_turn.py`, `routes_agent.py`) | 3 |
| confirm or drop the echo of an input | split across `turns.ts` and `rows_turn.ts`, through the shared array `waitingEchoes` | 3 |
| list the runs under a session | `/children`, `/runs` and `/tasks`, polled every 500 ms, 2 s and 3 s from the registry and process memory; children also arrive through the fold as delegate `ToolCall` Events | 2, 4 |
| project turns and producer spans | `derive/record_index.ts` and `derive/stream_index.ts` rebuild what `SessionRecord.turns()` and `run_graph` already give. Of the kernel's eight record projections, the UI asks for one. | 2 |
| name a View | seven words: projection, fold, index, derive, lens, snapshot, view | 2 |
| name a run | five words in the window: session, child, composite, run, topology run. "Topology run" means a session's run in the kernel and a one-shot application in the daemon. | 4 |
| work on the workspace | reads, search, diff, walk and write in Python (`daemon/workspace/`, 1,839 lines) and in TypeScript (`electron/service_host/`, 3,066 lines), held equal by a 2,352-line parity harness | 5 |
| hold a pane's projection | `shell.snapshots` and `AppState.controllerSnapshots` | 6 |

## Defects found on the way

These are behaviour faults, not naming faults. Each follows from a missing noun.

1. **A run's pane, a record opened from the dialog, and a deep link are followed by path. Each has no resume cursor and no reconnect, and each ends as an error.** The by-path route sends no `end` event. The window host turns the closed socket into `{ ev: "error" }`. `attachRecordRoot` always starts from seq `-1` (sections 1, 4). Delegate children are attached by session id (`App.tsx:637`) and are not affected. In the browser build, `EventSource`'s own retry may ask again from `-1` and replay the whole record in a loop; the review inferred this from the code and did not observe it.
2. **The by-path stream stops at the first `RunFinalised`.** A record that holds several endings, such as a session resumed after it ended, is cut short (section 1). The cause is deeper than the duplicate route: the registry resumes ended sessions, and the kernel defines `RunFinalised` as terminal.
3. **The editor does not re-read a file after a CLI driver's own `Edit`.** `writeCount` counts every `ToolResult`, including reads and greps, and never a `HarnessToolResult` (`stream_fold.ts:281`). The editor re-reads the open file only when that count moves (section 5).
4. **Between a `PATCH` and the next turn, the record and the manifest disagree.** Controls reach the record as `SessionChanged` only at the next turn (section 3).
5. **`daemon/runs/applications.py:108–109` says ending either pair-coding session ends the other.** The code cascades only from parent to child. The manifest gives `composite_of` one meaning, the parent whose end cascades (`registry.py:163–170`), so section 4's claim that the field means two things overstates it (review, correction 5).
6. **Two panes showing one record open two streams.** The pane registry's header says "one controller per session", and its code keys controllers by pane (section 6). Each pane opener checks only its own field (`childSid` or `runRoot`), so a child already open from the picker gets a second pane.
7. **A save in an ended session reaches the disk but not the record.** `append_event` refuses an ended session (review).

## What the code would state if it said what it is

The research was limited to what the thing is. This is the shape that follows from it, at the level of nouns. It does not say which files to move.

- **Run.** One type, at every level from the daemon up: a record root, the way the person reaches it (whether they may write), and its parent link. The UI's five words for a run become fields of this one type.
- **Follow.** One route and one attach, both keyed by record root. A session id resolves to a record root before following starts. Every followed record gets the cursor, reconnect and end handling that sessions get now.
- **View.** The word the code uses for every projection. The kernel's projections are asked for, not rebuilt. The UI's own Views (the transcript, the I/O documents, activity, follow, scene) are named as Views.
- **Input.** One noun for external events. Each user action is one of three kinds: an external event on a run, a cancel of a Producer, or a manifest edit. The echo belongs to the input, not to the fold.
- **Workspace.** A named store joined to the record in one place, with one rule for "a file changed". It has one implementation, or two that are named as a reference and a port.
- **Pane.** A View bound to one Run, or a form for a Run's initials. The window holds the tree of Runs, and the tiling lays that tree out.

## What the model does not place

The review found five things that are not a Run, a View, an input or the workspace:

- background tasks: processes in daemon memory with no record;
- the MCP channel: a model's tool call carried through the daemon, not a person's input;
- the CLI sign-in terminal;
- the catalog of recent workspaces;
- the assay report.

Each is either infrastructure or a noun still missing.

## The open questions, settled

1. **The missing nouns get names, and they live in the harness, not the kernel.** The user ruled "if there are missing names, then we need them". Section 13 places the harness in substrate-ui and keeps the kernel to its building blocks. The kernel already has the phrase "external event" (`kernel/runtime.py:819`) and can type it. The parent link, workspace, binding and follower are harness and surface nouns.
2. **The window shows the tree of runs as a tree.** The user's account is that the UI "follows from the topology that it actually is". A pane keeps its parent link, and the window lays panes out by that link. Delegation is an unfinished prototype (the user, 2026-12-10), so this lands with its next design.
3. **One home for the workspace's file operations: the TypeScript service host** (section 13, answer 4).
4. **The kernel's rule holds: `RunFinalised` is terminal.** A session that resumes after it ended starts a new run on the same record. The harness names a session's record as a sequence of runs, so the extension is stated, not hidden.
5. **Nesting follows the kernel.** The user's account is "up and down is the same thing at multiple levels", and that is what the kernel's composition provides: a run inside a Producer, exporting onto the outer Bus. Delegation's next direction either uses `composition.py`, or the kernel names the sibling-record kind beside it. Two unnamed kinds is the fault.

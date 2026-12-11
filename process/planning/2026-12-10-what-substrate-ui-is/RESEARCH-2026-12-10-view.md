# 2. View

*Every projection of a log, at every level. Nouns as in `GLOSSARY-2026-12-10-kernel-nouns.md`. Paths are relative to the worktree root: `substrate/` is the kernel and `substrate-ui/` is the app. The worktree is on branch `modular-refactor` as it stood on 2026-12-10.*

## What was read

**Read in full:**
- `substrate-ui/daemon/runs/records.py` lines 205–284 (the projection table and `_io`);
- `substrate-ui/web/vm/controller/rows.ts`;
- `substrate-ui/web/app/derive/io.ts`.

**Read by signature and header only:**
- the kernel: `record.py`, `views.py`, `session/record.py`, `session/language_view.py`, `session/language_lines.py`;
- the daemon: `daemon/sessions/language.py`, `daemon/sessions/routes_work.py`;
- the controller: `controller/session_work.ts`, `controller/language.ts`, `controller/kind_disposition.ts`;
- the window: the headers of eleven `web/app/derive/` files.

**Not read:** the bodies of the `derive/` folds, `stream.ts` beyond its header, `electron/window_host/main.ts` beyond a grep, the kernel's projection bodies, and the `web/reveal/` views. Claims about those rest on headers and greps.

## The kernel

The kernel has two kinds of View.

**Live Views** run inside a run and update on each matching Event during the append cycle. There are five standard ones: `BufferView`, `KindBuffer`, `KindCount`, `PerKindLatest` and `StartedCompletedCounts` (`substrate/src/substrate/views.py:24–100`). A topology declares them through `kernel/view.py:18` (`View[T]`). Predicates read them.

**Record projections** are functions over a finished or open record, bound onto `Record` as methods (`substrate/src/substrate/record.py:1017–1024`):

| Projection | Where it is defined | What it gives |
|---|---|---|
| `topology_graph` | `record.py:160` | the static structure, from `RunStarted`'s manifest |
| `run_graph` | `record.py:243` | each Producer instance as a node, with its spawn link and lifecycle span |
| `narrate` | `record.py:953` | narration lines |
| `narration_summary` | `record.py:965` | a summary of the narration |
| `explain_producer` | `record.py:397` | why a Producer ran |
| `trace_ancestry` | `record.py:406` | a Producer's chain of causes |
| `view_at` | `record.py:427` | any View's value at a given seq |
| `decisions_between` | `record.py:455` | the decisions between two points |

The session package adds `SessionRecord.turns()` (`session/record.py:132`), which rebuilds each turn and its replies from Events. It also adds `language_view` (`session/language_view.py:87`) over `language_lines` (`session/language_lines.py:59`).

So the kernel itself states the View noun twice: a live View inside the run, and a projection of the record. Both read the same log. The README's one definition ("any projection of the Bus") covers both.

## The daemon

The daemon serves kernel projections and adds a few of its own.

- **`PROJECTIONS`** (`daemon/runs/records.py:276–284`) maps a route name to a function over a record's events:
  - `run_graph`, `topology_graph`, `summary` (`narration_summary`), `narrate` and `narrate_full` call the kernel (`api.*`).
  - `events` returns the log as it is.
  - `io` (`records.py:205`) is the daemon's own projection: the seed input, the baseline, every non-kernel Event as an output, and the finalisation. The kernel has no counterpart.
  - `_topology_graph` (`records.py:239`) wraps the kernel's graph and adds `RunStarted`'s exports, baseline and config.
- **The rail row** `_record_summary` (`records.py:145`) calls `api.narration_summary` and `api.run_graph` (lines 155–156). It caches the result by the record's segment fingerprint in `App.record_summary_cache`.
- **The language view.** `GET /api/session/<id>/language` (`daemon/sessions/language.py:120`) runs the kernel's `language_view` in a child process (`language_child.py:36`). It holds one computation in flight per session, and caches the result in `App.language_cache`. The computation is the kernel's; the daemon only schedules and caches it.
- **Tasks, runs and children** are not projections of any record. `session_tasks` reads `h.app.tasks.tasks_of(...)` (`daemon/sessions/routes_work.py:15`). `session_children` reads `h.app.registry.list_children(...)` (line 39). `session_runs` reads the registry (line 57). All three answer from process memory and the session registry, not from the Bus.

## The hosts

The window host forwards streams and requests and folds nothing. `/api/records/by-path/events` passes through `electron/window_host/requests.ts:94` and `main.ts:24`. The project's canonical home registry (`WORKING_AGREEMENT.md` line 41) plans a `derive.ts` and a `folds.ts` for the window host and records "no file yet". The service host serves files, not Views; its role belongs to section 5.

## The controller

The controller's fold is the UI's main View.

- **`StreamFold`** (`web/vm/controller/stream_fold.ts`) consumes the Event stream in seq order. It dedups by seq, queues the events, and drains them per frame into a `Snapshot`.
- **The row table.** `rowsFor` dispatches each Event kind to a row fold (`web/vm/controller/rows.ts:15–41`). The table has 25 entries across `rows_turn.ts`, `rows_tool.ts` and `rows_notice.ts`. A kind with no entry falls through to the `KIND_DISPOSITION` check (`rows.ts:47–51`).
- **`KIND_DISPOSITION`** (`kind_disposition.ts`, 66 lines) marks each kind as drawn or hidden.

What this projection is called is the main naming finding. In the code it is a "fold", a "snapshot", "rows" and a "transcript", never a View. Its state lives in `Snapshot` and `RowState`, across the five modules that section 1 of the earlier review counted.

Beside the fold, the controller polls:

| Poll | Interval | Where | What it reads |
|---|---|---|---|
| tasks | 3 s | `session_work.ts:32` | process memory |
| runs | 2 s | `session_work.ts:50` | the registry |
| children | 500 ms | `session_work.ts:72` | the registry |
| language | 200 ms debounce | `language.ts:19` | a kernel projection |

The children poll runs only while the fold has seen an open delegate call (`delegateCalls`, `session_work.ts:64,71`). So one fact, "this session has a child", reaches the controller twice: as a `ToolCall` Event folded from the Bus, and as a registry row polled over HTTP.

## The window and panes

`web/app/derive/` holds 36 modules. Most of them are pure functions of state. Seven of them project the pane's raw Event array, which `Snapshot.rawEnvelopes` holds:

| Module | What it projects | Kernel counterpart |
|---|---|---|
| `stream.ts`, `stream_index.ts` | the meta stream: rows, spans on three lifelines (model, tool, …) in sequence-diagram form, lanes, the side graph | `run_graph` holds each Producer instance's lifecycle span; the UI derives its spans itself from raw Events (`stream_index.ts:12,31–35`) |
| `record_index.ts` | the turn each user message opened, by seq, from `UserMessage.payload.turn_index` (`record_index.ts:65`), and a call's result by call id | `SessionRecord.turns()` rebuilds the same turns from the same Events |
| `io.ts` | `ioDocs` (`io.ts:21`): `UserMessage`, `ModelReply`, `FinalAnswer` and `ToolResult` as documents | none. The daemon's `io` projection shares the name but projects something else (seed, baseline, non-kernel Events, finalisation), and no file under `web/` or `electron/` requests it (grep for `/io`) |
| `activity_fold.ts`, `follow_fold.ts`, `inspector_fold.ts` | files a session's calls touched; edits in flight; one file's history | none; these join the Bus with the workspace (section 5) |
| `structure.ts` | the structure lens | reads the daemon's `topology_graph`, which `catalog_reads.ts:45` fetches; the one place the UI uses a kernel projection directly |

`scene.ts` projects the latest numeric grid on the record; it has no kernel counterpart.

The four `*_fold.ts` and `*_index.ts` modules all exist for one reason, given in their headers: frame cost at 193,605 Events. Each replaced a whole-record scan with an incremental fold. That is the kernel's own live View design (update on matching Events, `views.py`), arrived at separately and never named as a View.

## Answers to the glossary's open questions

**Question 4: which UI projections duplicate a kernel projection, and which have none.**

Duplicates, or near-duplicates:
- the stream lifelines' spans (`run_graph`);
- the turn index (`SessionRecord.turns()`);
- the children list, which reaches the UI both from the Bus and from the registry.

No kernel counterpart:
- the transcript rows;
- `ioDocs`;
- the activity, follow and inspector folds;
- the scene;
- the daemon's `io`.

Of the kernel projections, the UI asks for only `topology_graph`. The daemon also uses `run_graph` and `narration_summary` for the rail. `narrate`, `narrate_full`, `explain_producer`, `trace_ancestry`, `view_at` and `decisions_between` have no caller in `web/` or `electron/` (grep).

**Question 3, in part.** "Fold", "index", "derive", "projection", "lens", "snapshot" and "view" name one noun at different levels:

| Word | Where it is used |
|---|---|
| projection | `PROJECTIONS`, `RAW_PROJECTIONS` in the daemon |
| fold | `StreamFold`, `rows*.ts` `fold*` functions, `derive/*_fold.ts` |
| index | `derive/*_index.ts` |
| derive | the `web/app/derive/` folder |
| lens | the meta panel's lenses: io, structure, scene, stream |
| snapshot | the controller's output |
| view | the kernel; in the UI, only for React components (`EditorView`, `LinesView`) |

## Facts the synthesis needs

1. The kernel defines View twice: live Views in the run (`views.py`), and record projections bound onto `Record` (`record.py:1017–1024`). The UI's projections are all of the second kind, but several are written incrementally, like the first.
2. The controller's fold is the UI's main View, and the code never calls it one. Seven words name the one noun.
3. The UI re-derives two kernel projections from raw Events: Producer spans (`run_graph`) and turns (`SessionRecord.turns()`). It uses only `topology_graph` of the kernel's eight record projections.
4. Tasks, runs and children reach the UI as polls of registry and process memory, on 3 s, 2 s and 500 ms timers, not as projections of the Bus. Children also arrive through the fold as delegate `ToolCall` Events, so one fact has two paths.
5. Two unrelated projections are both named `io`, one in the daemon and one in `derive/io.ts`, and the daemon's has no UI caller.
6. The window host's planned derivation (`derive.ts`, `folds.ts`) does not exist. Every projection the UI draws runs in the renderer.

# REVIEW — substrate-ui modular refactor, midway

*2026-12-10. A review of the refactor after chains A, D and F, given by the Architect and recorded here verbatim. The Architect's direction: the review is canon. `PLAN-2026-12-10-review-corrections.md` beside it verifies each finding against the code and applies it.*

---

The refactor holds up. The daemon's shape is the strongest part of it. The controller's shape is the weakest: its pieces are split up but still lean on each other's state. Naming is the most uneven, mostly in the daemon's route names and a few editor files. Chains A (server.py), D (the controller) and F (the editor) are done. E, C, B and G have not started, so App.tsx, electron/main.ts, the two hosts and the harness are still at their old size. I sampled the code rather than reading every file: the plan, the breakdown, server.py, daemon/handler.py, .importlinter, session_controller.ts, controller/host.ts, Centre.tsx, centre/context.ts, plus line counts and line widths across all the new modules. I didn't read the merge note, the review, the cards or the BLACKBOARD.

## The target shape

server.py → daemon/. This one is right and easy to defend. server.py dropped from 7,724 lines to 201. The new folders follow features (workspace/, drivers/, sessions/, runs/), so a change to one feature touches one folder. Two import-linter contracts enforce the layers, one of them forbidding any import of server from inside daemon/. The handler is now ordered route tables. Each route is a plain function taking h: Exchange, and none of the 15 route modules reach into the exchange's private parts: there are zero h._ calls. The rules for keeping behaviour stable (the fault location tags, each method's own 404, the order of the route tables) are named and pinned by tests. The one soft spot is that every domain module types app: App under TYPE_CHECKING, from a layer above it. The plan records this, but it means the layer contract has a hole at its centre. Moving App out (or a Protocol of what routes read from it) into a low layer would close it.

session_controller.ts → controller/. The split worked: 2,475 lines became 267 plus 19 modules, and the biggest, stream_fold.ts, is 405. The claim behind it is weaker than the plan says. The plan says each collaborator "owns its own state". In fact AttachHost hands Attach three live mutable objects that belong to other collaborators: turns.waitingEchoes, work.childrenSeen and the shared rowState. So Attach still writes into its neighbours' state, and the interface just makes that visible. Two more problems:

- controlRow (putting a control's outcome in the transcript as a row) lives on Settings, yet SessionWork, Language, Turns and Slash all borrow it from there. Writing to the transcript is not a settings job.
- host.ts declares eight host interfaces. The comments for appendTranscript and controlRow are copied four to five times each. One TranscriptSink { appendTranscript, controlRow } interface, owned by the fold, would fix both problems and shrink host.ts.

The constructor is now about 100 lines of closures wiring the parts to each other. Some reach parts not built yet (this.settings is used before it is assigned), which works only because the arrows run later. That holds today and breaks silently the day someone calls one of them during construction.

Centre.tsx → cm/, centre/, buffers and actions. The plan's reason for this split is sound and it delivered: the four import cycles are gone, and dependency-cruiser now runs with no list of known exceptions. Keeping the buffer registry at module level is right, for the reason the plan gives: it keeps unsaved typing when the editor unmounts.

## The transformations

The method suits a refactor that must not change behaviour: comments rewritten first, then moves checked so the code is unchanged apart from comments, routes moved in two commits, tests updated in the same commit as the code, no re-exports left behind. One check is still owed. At chain D's end, 181 of 182 checks passed. The one failure was the cursor-agent login. The commit records it, but it should be shown to fail the same way on main, not just assumed to.

The bound doesn't measure what it says. "Under 500 lines" counts lines, and the TypeScript is written in very wide lines:

| File | Lines | Longest line | Lines over 160 chars |
|---|---|---|---|
| Centre.tsx | 184 | 506 chars | 10 |
| EditorView.tsx | 283 | 357 | 38 |
| centre/use_shown_file.ts | 195 | 319 | 9 |

Centre.tsx's drop handler is one 500-character line. The line counts look healthy. The files are not easy to read. That isn't the refactor's fault, but the plan sets a size goal and never bounds width. A print width (Prettier, or an ESLint max-len in warn mode) would make the bound honest.

## Names

The daemon's route functions are named in four different styles:

| Style | Examples |
|---|---|
| session_create-style | session_get, session_turn |
| _endpoint suffix | models_endpoint, cli_pty_start_endpoint |
| noun then verb | records_list, assay_get, runs_clear, workspace_add |
| odd ones | agent_turn, child_name_get (serves /api/resolve_child) |

One convention should be picked and renamed in a single commit. The tests that pin API_REFUSED.cause change in the same commit, so this is cheap.

Other daemon names:

- sessions/language.py holds a route without the routes_ prefix every other route module has.
- sessions/catalog.py sits next to routes_catalog.py, but holds only the session-list snapshot. session_list.py would say what it is.
- runs/ mostly holds record reading (records.py, routes_records.py). records/ would describe it better.
- The workspace/routes_*.py functions are all named session_* after their URL. That's defensible, but it reads oddly inside a folder called workspace.
- Every route-table entry wraps its function in a lambda that only forwards the arguments: lambda h: session_list(h). Passing the function itself removes the clutter.

Editor names:

- centre/context.ts exports CentreContext, which is a plain object, not a React context. CentreParts or CentreRefs would avoid the misreading.
- active_group.ts exports HOOKS (key-binding callbacks), which sits beside the centre/use_* React hooks. BINDING_CALLS would avoid the clash.
- chips.ts and selection_chip.ts do related jobs with no visible boundary between them.
- cm/look.ts and derive/look.ts share a name across folders.
- useShownFile(ctx, st, writes, reloads, listener, configured) takes six positional arguments. An options object would name them at the call site.

Most of the other new names are clear: tabs.ts, layout.ts, buffers.ts, save_for_send.ts, cm/find.ts, rows_turn.ts, stream_fold.ts, exchange.py, listeners.py, trace.py.

## Recommended next steps

1. Before chain E starts, one card renames the daemon's routes to one convention.
2. Another card moves controlRow and appendTranscript into one transcript interface and stops Attach from writing into the other collaborators' state.
3. Add a line-width check to the static checks, so chains E, C, B and G are measured in readable lines and not raw lines.

Each of these is cheaper now than after App.tsx and electron/main.ts are split in the same style.

---

*With the review, the Architect's direction of 2026-12-10: no abbreviations in names ("ref -> reference, for example ... full words are preferable"), and very long lines are a failure of the size bound, not a way to meet it.*

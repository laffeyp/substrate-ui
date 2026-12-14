# REVIEW — the modular refactor so far, from first principles

*2026-12-10. Branch `modular-refactor` at `b21e3042`: 289 commits, 202 of them on code. Chains A (`server.py`), D (`web/vm/session_controller.ts`) and F (the editor) are done; E, C, B and G have not started. Three independent reads, one per chain, plus spot checks. Coverage: the controller reviewer read all 19 `web/vm/controller/` files and the facade in full, and every behaviour claim below about the controller rests on that read. The editor reviewer read every refactored editor file in full, and only grepped the untouched ones. The daemon reviewer read 11 of about 45 `daemon/` modules in full and the rest by signature, imports and excerpt. Four claims were checked again by grep: `endedEmittedFor`, `App`'s fields, `listeners.py:74` and `rows_turn.ts:59`.*

## Verdict

Keep the branch, but don't finish it with the plan as written. Undoing it would discard moves that any better design also makes:

- `exchange.py`, the workspace core, `text_forms.py`, `process.py` and the CLI adapter table in the daemon;
- `stream_fold.ts`, the row table and the leaves in the controller;
- `cm/*`, `tabs.ts`, `layout.ts` and the end of the four import cycles in the editor.

Each of these hides one decision behind a small interface, and tests have checked every one of them. No reviewer found a behaviour change caused by a move.

What is wrong is the method, not the moves. The plan cut each file by the jobs its code already did, checked that each commit only moved code, and measured success in lines. That method puts the old design into new files. Where the old file held a lot of shared mutable state, the new files share it the same way. The fix is a second pass that gives that state one owner each. That pass is made of further moves, plus a few small rewrites that tests guard. Chains E, C, B and G need a new plan before they run, because `App.tsx` would repeat the controller's problems exactly (plan §3.4: "State ownership does not move").

## What the method breaks, by name

- **Parnas, "On the Criteria To Be Used in Decomposing Systems into Modules" (1972).** Parnas showed that cutting a program by the steps it performs spreads its data across modules, and that each module should instead hide one design decision. The plan's rule is "the split follows the jobs the code already has", which is the first kind of cut. The controller shows the result: `Attach`, `Turns` and `SessionWork` are steps, and the fold's per-record data belongs to none of them.
- **Ousterhout, *A Philosophy of Software Design* (2018): shallow modules and pass-through methods.**
  - `web/vm/controller/host.ts` spends 203 lines on nine host interfaces. `SlashHost` alone has 16 members.
  - The facade has 34 one-line delegations (`session_controller.ts:196–238`).
  - `daemon/waits.py` is 18 lines and `record_io.py` is 33. `record_io.to_builtins` only renames `msgspec.to_builtins`.
- **Goodhart's law.** "Under 500 lines" stood in for "one job per file", then became the test of the work. The bound counts lines but not their width:
  - `Centre.tsx` passes at 184 lines with a 506-character line (line 174).
  - `EditorView.tsx` has 83 lines over 100 columns.
  - The daemon has 42 lines over 100 columns.
- **Connascence (Page-Jones).** Strong coupling should stay inside one module. The split moved it across files:
  - Identity: `Attach` truncates `Turns`' `waitingEchoes` (`attach.ts:345`). `rows_turn.ts:46` splices it, and `rows_turn.ts:59` adds to `StreamFold`'s `rowSeqs` directly.
  - Execution order: the controller's constructor captures `this.turns.waitingEchoes`, `this.work.childrenSeen` and `this.fold.rowSeqs` while it is still building, so the order of lines 86–169 matters.
- **Fowler, *Refactoring*: Move Field before Move Function; Feature Envy; Insider Trading.** The plan moved functions and left the data where it was.
  - `controlRow` lives in `Settings`, and four other modules write the transcript through it.
  - `App` (`daemon/app_state.py:25–74`) declares the private caches of lower modules:
    - `cli_pty_*` belong to `drivers/login.py`;
    - `version_cache*` belong to `drivers/cli_versions.py`;
    - `responder_cache` and the model caches belong to `drivers/resolver.py`;
    - `record_summary_cache` belongs to `runs/records.py`;
    - `language_*` belong to `sessions/language.py`.

  Lower modules read these fields by name through a type-only import, which `.importlinter` excludes (`exclude_type_checking_imports = True`). The layer check passes on imports while the data runs upward.
- **Beck: "make the change easy, then make the easy change".** A refactor is shaped by the change it prepares. This one prepares no change, so nothing tested whether a boundary was in the right place.
- **Foote and Yoder, "Big Ball of Mud" (1997): Sweeping It Under the Rug.** `SessionController` and `Centre` are clean fronts, and the state behind them is still tangled.
- **Conway's law.** The code copies the process that made it. One card made one move, a builder that read only the card made it, and a check proved each commit was a move. The result is one module per card-sized job, renamed module by module with no rule across the package. The four route-name styles come from that.
- **Evans: ubiquitous language.** The project locks a vocabulary for its signals and none for its code names:
  - `Attach` names one verb and owns opening, ending and force-closing.
  - `CentreContext` is not a React context.
  - `HOOKS` holds key-binding callbacks and sits beside the `use_*` React hooks.
  - `cm/look.ts` and `derive/look.ts` share a name.
  - Four modules use "shown" for four different things: the `shown` ref, the `SHOWN` map, the store field `showing` and `shownEditor`.

The daemon came through best for a plain reason. HTTP routes share no state with each other, so cutting by job and cutting by hidden decision gave the same cut there. The method fails only where the source held shared mutable state.

## Findings, by area

### The daemon (`server.py` → `daemon/`)

Right: the feature folders, the route table in `handler.py` (same order as `main`'s `do_GET`, checked by diff), `Exchange` as the HTTP layer, and test patches that reach every caller (`paths.sessions_base`, `cli_versions.cli_command`).

Wrong:

1. **`App` is a bag of other modules' state**, as listed above. Each domain package should own a state object (`DriverState`, `RecordState`, `LanguageState`), and `App` should hold those objects without naming their fields. `app_state.py:13` imports `sessions.build`, which takes `App` back (`build.py:37`), so the layers form a typed loop.
2. **`workspace/routes_*.py` are session routes in the workspace folder.**
   - Every function is named `session_*`.
   - `session_workspace_root` (`routes_read.py:81`) reads the session registry, and `routes_write.py` and `routes_search.py` import it.
   - These routes belong with the other session routes, and `workspace/` should never see `Exchange`.
3. **Routes are named in four styles**:
   - `session_create`;
   - `models_endpoint` and `cli_status_endpoint`;
   - `records_list`, `assay_get` and `runs_clear`;
   - `agent_turn` and `child_name_get`, which serves `/api/resolve_child`.
4. **Misfiled modules and functions.**
   - `sessions/language.py` holds a state class and a route, and has no `routes_` prefix.
   - `runs/records.py:21` `session_worktree_diff` is a session concern.
   - `runs/` mostly reads records.
   - `routes_work.py` names nothing.
5. **A side effect and three leftovers.**
   - `listeners.py:74` sets `app.mcp_base` when the TCP server is built, so model drivers have no MCP address until a listener exists.
   - `paths.sessions_dir_root()` duplicates `sessions_base()`.
   - `do_PATCH`, `do_PUT` and `do_DELETE` still dispatch by hand-written `if` chains, outside the route tables.
   - `handler.py` uses lambdas that only forward their arguments.

### The controller (`session_controller.ts` → `controller/`)

Right: `StreamFold` is the best module on the branch. It owns the cursor, dedup, queue, frame budget, dirty flags and the rule for writing in place or copying. The row table is a real secret. The leaves (`wire`, `model_error`, `kind_disposition`, `empty_snapshot`, `catalog_reads`, `language`) hang together.

Wrong:

1. **The per-record fold state has no owner.**
   - `rowState`, `waitingEchoes`, `saveWarnings`, `rowSeqs`, `ackPending` and `childrenSeen` all describe one record being folded.
   - Four modules own them and three others write them.
   - `rowState` is not `readonly`, yet two hosts alias it.
2. **`Attach` resets about 30 snapshot fields by hand, three times** (`attach.ts:84–117`, `144–172`, `229–278`).
3. **`endedEmittedFor` is dead.** `session_controller.ts:165` writes it and `attach.ts:349` resets it, but no code reads it. It was dead on `main` too.
4. **Tracing "send a turn" takes 8 files and about 13 hops.** Half the hops are closures that can only be decoded through `host.ts`. Each part is easier to read than before, and the whole flow is harder.
5. **`disconnect()` stops only the fold** (`session_controller.ts:240`). The polls in `SessionWork` and `Language` keep running after a pane closes. `main` did the same.
6. **Small defects left by the moves.**
   - `turns.ts:15` still says the editor registers its save in `Centre.tsx`; it is now `save_for_send.ts`.
   - `rows.ts:50` still prefixes its warning with `[session_controller]`.
   - The bodies in `rows_*.ts` keep the class's indentation and end in a bare `return;`.
   - `save_for_send.ts:9` imports a setter from `vm/controller/turns` past the facade.

### The editor (`Centre.tsx`, `EditorView.tsx`)

Right: `cm/*` (except that `CONF` sits in `look.ts`), `tabs.ts`, `layout.ts`, `Tab.tsx`, `Follow.tsx` and `selection_chip.ts`. The import cycles are gone, and dependency-cruiser runs with no exception list. Hook and effect order match `main`.

Wrong:

1. **`buffers.ts` is ten exported mutable maps and a protocol callers must know.** A save calls `wrote()` before and after the PUT, updates `DISK` and `SHAS` on success, then sets the unsaved flag. That save is written three times: `use_save.ts:28–35`, `buffers.ts:118–130` and `save_for_send.ts:35–44`. The copies already differ: `use_save` does not catch a failed fetch, and the other two do.
2. **`Centre` was cut into pieces, not into units.**
   - `CentreContext` is 12 refs and closures in one bag.
   - `useShownFile` takes six positional arguments, two of them from `centreExtensions`.
   - `useSave` hands `reloads` to `useShownFile`, which ties their order together.
   - `useFind` and `useSave` are real units. The rest is the old function split along line ranges.
3. **Duplicates and naming clashes.**
   - `ctx.key` duplicates `bufferKey`.
   - `markUnsaved` duplicates `setUnsaved`.
   - `BASES` is computed twice (`use_shown_file.ts:133`, `182`).
   - The component `EditorView` and CodeMirror's `EditorView` share a name, and `Centre.tsx` imports both.

## The target

**Daemon.** Keep the folders, and make three moves:

1. An `http/` layer holds `exchange`, `handler`, `listeners` and one `routes/` folder with a module per URL resource: `session.py`, `session_files.py`, `session_search.py`, `records.py`, `topology.py`, `cli.py`.
2. The domain packages below it never take `h: Exchange`.
3. Each domain package owns its state object.

One naming rule covers every route: `<resource>_<verb>`, chosen once and applied in one commit together with the tests that pin `API_REFUSED.cause`.

**Controller.** Four deep modules and a thin facade:

| Module | What it owns |
|---|---|
| `RecordFold` | `StreamFold`, the row folds, all per-record state, a single `reset()`, one fresh-record patch, and a transcript port (`appendTranscript`, `controlRow`, `note`). `Turns` calls `fold.expectEcho(...)` and `fold.expectAck(...)` instead of pushing into shared arrays. |
| `SessionLifecycle` | `Attach`, `Turns`, and `SessionWork`'s timers, with a `dispose()` that `disconnect()` calls |
| `Catalog` | `CatalogReads`, `Picks`, `Studio`, `wire` |
| `Slash` | the command table over the facade's public actions, with no host of its own |

The controller reviewer considered two other designs and rejected both:

- Reducers would copy collections on every envelope and lose the flat frame cost measured at 193,605 envelopes.
- An event bus would hide the orderings that matter, such as `TURN_ACK` relative to the POST.

**Editor.** A `Document` per session and path, held in one module-wide `Map`:

- It owns the disk text, sha, line ends, codec, base, diff, kept `EditorState`, scroll and write count.
- It has one `save(text, view, overwrite)`, called by the editor's save, `writeBuffer` and `save_for_send`.
- `Centre` keeps one CodeMirror view and swaps documents in and out.
- `useShownFile` absorbs `centreExtensions` and takes the context plus an options object.

This is a rewrite, not a move. It has to prove two things again: the guard that stops a stale write landing, and the timing of `EDITOR_FILE_SHOWN` (invariant S11).

## What the method must change

1. **Every module states its secret and its data.** The plan's tables gain two columns: the decision the module hides, and the state it alone writes. A module with no secret merges into its caller, and one that writes another module's state is a finding.
2. **Fields move before functions.** Moving a function whose data stays behind is not a finished card.
3. **Small rewrites are allowed where a move cannot give the data one owner.** The three save copies and the three record resets are examples. Each rewrite is its own card, with the specs and gates that cover it named. The comment-only check and the moves-only diff check stay in force for moves.
4. **The bound measures readable size.** A line-width check (a Prettier print width, or ESLint `max-len` in warning mode first) joins the static checks. The bound counts lines at that width.
5. **One interface per job, not per caller.** A host interface that lists most of its caller's needs (`SlashHost`, 16 members) shows the boundary is in the wrong place.
6. **Names are set package-wide before any renames start**, and the code names join the canonical home registry.
7. **Chains E, C, B and G are planned again under these rules before they run.** `App.tsx` gets state owners, not an `AppHost`.

## Order

1. Rewrite the plan's sections 3.3, 3.4 and 3.6 and the harness sections under the rules above. Add an amendment section for chains A, D and F.
2. Run the amendments for the finished chains, one card per owner:
   - the controller's `RecordFold` with its transcript port;
   - the editor's `Document`;
   - the daemon's state objects and the `http/` routes;
   - then the naming pass.
3. Run chains E, C, B and G under the new plan.

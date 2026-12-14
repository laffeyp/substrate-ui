# PLAN — corrections from the midway review of the modular refactor

*2026-12-10, round 1. Applies `REVIEW-2026-12-10-modular-refactor-midway.md`, which the Architect ruled canon, and the Architect's two directions of the same day: no abbreviations in names, and very long lines are a failure of the size bound. Each finding below was checked against the code on `modular-refactor` at `dcbb96fb` before a correction was written for it. The refactor's plan (`../2026-12-07-modular-refactor/PLAN-2026-12-07-modular-refactor-r4.md`) stays in force; this plan comes before its chain E.*

## 1. What went wrong

The refactor's bound was "every source file under 500 lines". The plan counted lines and never bounded their width, and the TypeScript has no width rule: `eslint.config.mjs` has no `max-len` and the repository has no formatter. Python is held at 100 columns by `ruff format` (`ruff.toml`, `line-length = 100`, the kernel's setting); TypeScript is held to nothing.

So a file could sit under 500 lines by packing code into wide lines, and several do. `Centre.tsx`'s drop handler is one line of 506 characters. `EditorView.tsx` has 38 lines over 160. A line count that rewards wide lines measures nothing. Every TypeScript file's size must be measured again at a fixed width before any file counts as done. The three chains done so far (A, D, F) are done in their moves, and not yet in their sizes.

## 2. The findings, as verified

| # | Finding | Verified at `dcbb96fb` |
|---|---|---|
| R1 | No width bound; very wide TypeScript lines | No `max-len`, no formatter; `Centre.tsx` line 529 is 506 characters. |
| R2 | The daemon's route functions follow four naming styles | 54 functions in the 15 route modules, 46 of them named in the route tables: `session_get`, `models_endpoint`, `records_list`, `child_name_get` and the rest. |
| R3 | `sessions/language.py` holds a route without the `routes_` prefix | `session_language` is in `sessions/language.py`. |
| R4 | `sessions/catalog.py` holds only the session-list snapshot | Its one interface name is `list_sessions_snapshot`. |
| R5 | `runs/` mostly holds record reading | `records.py` and `routes_records.py` read records; `applications.py` and `routes_topology.py` launch topology runs. |
| R6 | `workspace/routes_*.py` functions are named `session_*` | 13 functions, `session_workspace_root` to `session_file_written`. |
| R7 | Route tables wrap each function in a forwarding lambda | `daemon/handler.py` holds 49 `lambda`s; 36 pass their arguments through unchanged. |
| R8 | Domain modules annotate `app: App` from a layer above them | 14 modules under `daemon/` import `App` from `daemon.app_state` under `TYPE_CHECKING`; `.importlinter` excludes those imports, so the layers contract cannot see them. |
| R9 | `controlRow` lives on `Settings`; four collaborators borrow it | The constructor hands `this.settings.controlRow` to `SessionWork`, `Language`, `Turns` and `Slash`. |
| R10 | `host.ts`'s interfaces repeat the transcript members | `appendTranscript`'s comment appears five times and `controlRow`'s four times, across eight interfaces. |
| R11 | `Attach` writes into its neighbours' state | `AttachHost` carries `turns.waitingEchoes`, `work.childrenSeen` and `rowState` as live objects. |
| R12 | The constructor's closures reach parts not yet built | The `SessionWork`, `Language`, `Turns` and `Slash` hosts call `this.settings` before it is assigned, and every host calls `this.fold` before it is assigned. |
| R13 | `CentreContext` is not a React context | `centre/context.ts` exports a plain interface. |
| R14 | `HOOKS` in `active_group.ts` sits beside React hooks | `HOOKS` is a `BindingHooks` object of key-binding callbacks. |
| R15 | `chips.ts` and `selection_chip.ts` have no visible boundary | Both make chips for the input bar. |
| R16 | `cm/look.ts` and `derive/look.ts` share a name | Both exist. |
| R17 | `useShownFile` takes six positional arguments | `useShownFile(ctx, st, writes, reloads, listener, configured)`. |
| R18 | The `cursor-agent` failure is assumed, not shown | Run directly, `cursor-agent --list-models` answers "Authentication required": the CLI's login, outside any code. Closed. |
| D1 | Names are abbreviated (`ref`, `ctx`, `st`, `snap`, `env`, `ev`, `h` …) | The Architect's direction; the check in correction 2 counts them. |

## 3. The corrections

Each correction is one or more sprint cards, numbered on from 46, in this order. A card keeps behaviour unchanged and is graded as the refactor's cards are:
- by the diff;
- by the checks the card names;
- by the gates that drive the code it touches, each run alone.

The card drafted as sprint 46 for chain E (`sprint-046-window-types.md`) waits; it is renumbered after these.

**Correction 1: a width bound (R1).** Every line under 100 columns, the width Python already keeps.
- TypeScript is formatted by Prettier 3.10.2 (MIT, Node ≥ 14), exact-pinned in `devDependencies`, with `printWidth: 100` in `.prettierrc.json`. Prettier's own documentation recommends against widths over 80 for readability. 100 is the project's existing bound, so one width holds both languages.
- `npm run format` writes the formatting, and `npm run format:check` checks it. The check joins the static checks, the commit hook and CI.
- Python adds `E501` to `ruff.toml`'s `extend-select`, so a comment or string over 100 fails as well as code.
- One card, with three commits:
  1. the tool and its configuration;
  2. the reformat of `web/`, `electron/`, `harness/` and `scripts/`, in one commit. It changes no code: `scripts/check_code_unchanged.py` compares each file's compiled output, which formatting does not change. Any file it flags is read line by line.
  3. the Python lines over 100 wrapped by hand, with `E501` on.

  The generated `*.gen.ts` files are formatted by their generator or excluded, as `scripts/gen_signals.py` writes them.

**Correction 2: the size bound measured again (R1).**
- After the reformat, every source file the refactor's plan lists is counted again.
- A file over 500 lines at 100 columns is not done. Its chain gets a card that splits it by job, as the plan's rules say. This applies to the done chains too: `EditorView.tsx` and the files moved out of `Centre.tsx` are counted again like the rest.
- The plan's section 2 table and the breakdown each get a new round with the new counts.
- A second static check fails any source file over 500 lines: `scripts/check_file_size.py`, with a baseline of the files not yet split, which only shrinks. The bound is checked from here on, not asserted.

**Correction 3: no abbreviations (D1).**
- `scripts/check_names.py` reads every name the code declares: variables, parameters, functions, classes, members and types.
  - For TypeScript it walks the compiler's syntax tree.
  - For Python it walks `ast`.
- It fails a name that is, or holds as a word, a listed abbreviation. Two kinds are listed:
  - the closed list in its file (`ref`, `refs`, `ctx`, `st`, `snap`, `env`, `ev`, `evt`, `fn`, `cb`, `ws`, `sid`, `msg`, `req`, `res`, `idx`, `el`, `btn`, `cfg`, `conf`, `opts`, `args` where a name is meant, `tmp`, `val`, `num`, `obj`, `arr`, `str`, `len`, `src`, `dst`, `prev`, `cur`, `init`, `rel`, `dir`, `doc`, `pos`, `pkg`, `info`, `stats`, `util`, `impl`, `ctl`, `mgr`);
  - single-letter names.
- Names a library or the platform declares are not ours and pass: React's `ref` prop, `useRef`, DOM members, CodeMirror's `doc`.
- Existing names are held in `scripts/names_baseline.json`, file by file. The baseline only shrinks, and a new or moved file starts with none.
- Each later card renames the names in the files it touches. The cards below rename every abbreviated name in the code chains A, D and F made.

**Correction 4: the daemon's names and layer (R2–R8).**
- **Card A, one convention for routes.** A route function is named `<resource>_<action>`, after what it serves and what it does: `session_create`, `session_read`, `session_update`, `session_delete`, `turn_send`, `models_list`, `cli_sign_in_start`, `child_name_resolve`. The card's table names each of the 54, and the rename lands in one commit with the tests that pin `API_REFUSED.cause`.
  - The workspace routes are named for what they serve: `file_read`, `files_list`, `file_write` and so on (R6).
  - `sessions/language.py` becomes `sessions/routes_language.py` (R3).
  - `sessions/catalog.py` becomes `sessions/session_list.py` (R4).
  - `records.py` and `routes_records.py` move to a new `daemon/records/`. `runs/` keeps the topology runs (R5).
  - The route tables name each function itself; a lambda stays only where it reorders arguments (R7).
  - The exchange parameter `h` becomes `exchange`, and every abbreviated name in `daemon/` and `server.py` gets its full word.
- **Card B, the layer.** `daemon/app_view.py`, in the lowest layer, declares an `AppView` `Protocol` with the members the domain modules read from `App`. Those modules annotate `app: AppView` and import nothing from `app_state`; mypy checks that `App` satisfies it. The `exclude_type_checking_imports` setting then excludes nothing (R8).

**Correction 5: the controller's shape (R9–R12).**
- `controller/transcript.ts` declares `TranscriptSink { appendTranscript, controlRow }`. The fold owns it, and `controlRow` moves there from `Settings`.
- Every host interface that wrote a transcript row takes the sink, and `host.ts` states each member once (R9, R10).
- `Attach` no longer holds another part's state. `Turns`, `SessionWork` and `RowState` each get one method that clears what they own for a new record: `clearEchoes`, `forgetChildren`, `clearCalls`. `AttachHost` calls those methods (R11).
- The constructor builds each part after every part its host reaches, so no closure names a part before it is assigned. A spec constructs the controller and calls each host member once during construction, and fails if one throws (R12).
- Every abbreviated name in `web/vm/session_controller.ts` and `web/vm/controller/` gets its full word.

**Correction 6: the editor's names (R13–R17).**
- `CentreContext` becomes `CentreParts`, in `centre/parts.ts`.
- `HOOKS` becomes `BINDING_CALLS`.
- `selectionChip` and `addSelection` join `chips.ts`, the one module that makes chips.
- `cm/look.ts` becomes `cm/code_theme.ts`.
- `useShownFile` takes one named options object.
- Every abbreviated name under `web/app/editor/` gets its full word.

**Then chain E.**
- Chain E starts from the measured counts and the two checks.
- Its cards write no abbreviated name and no line over 100 columns.
- The refactor's breakdown gets its next round, carrying corrections 1 to 6 as sprints 46 on.

## 4. How each correction is checked

| Correction | Check |
|---|---|
| 1 | The reformat commit: `check_code_unchanged.py` 0; `npm run format:check`, `ruff check` (with `E501`) and `ruff format --check` 0; build, unit specs, `test:py` |
| 2 | `check_file_size.py` 0 with its baseline; each split card is graded as the refactor's moves are |
| 3 | `check_names.py` 0 with its baseline; a planted `ctx` in a new file fails it |
| 4, 5, 6 | Each rename by its word diff (only the names in the card's table); the tests and the gates that drive the renamed code, each alone; for card B, `lint-imports` and mypy |

At correction 6's end, the full chain-end list runs once, since every TypeScript file has changed.

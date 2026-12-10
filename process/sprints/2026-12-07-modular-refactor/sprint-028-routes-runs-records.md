---
id: 28
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 28 — the record routes in `daemon/runs/routes_records.py`

## scope

The last route family leaves `Handler` and `do_GET`: the record list (`GET /api/records`), one record and its projections (`GET /api/records/<name>[/…]`, `_api_record`, with `_explain`), the divergence of two records (`GET /api/diff`, `_diff`), the bundle catalog (`GET /api/bundles`), a session worktree's changes (`GET /api/worktree_diff`), the assays (`GET /api/assays`, `GET /api/assay/<name>`, with `_assays_index` and `_assay_report`), a delegate child's served name (`GET /api/resolve_child`), and clearing the session runs (`POST /api/runs/clear`, `_clear_runs`). The four methods become module-level functions of the exchange; the six bodies now inline in `do_GET` become functions beside them; all twelve move to `daemon/runs/routes_records.py`; the names `server.py` calls take names that say what they answer. This closes batch A7 (the plan's `daemon/runs/routes_records.py` row, section 3.1).

## prerequisites

- 27 (the topology-run routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`_assays_index`, `_assay_report`, `Handler._clear_runs`, `_api_record`, `_diff`, `_explain`, `do_GET`, `do_POST`), `daemon/runs/routes_topology.py` (the shape of a moved route module), and each file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`: the baseline is 641 passed, 5 skipped, and the Supervisor runs the full suite after you report.

## what the Supervisor checked before this card

- `_clear_runs` uses `self.app`, `self.json`; `_api_record` uses `self.app`, `self.error`, `self.json`, `self._explain`; `_diff` and `_explain` use `self.error`, `self.json`. None uses a `server.py` name. `do_POST` calls `_clear_runs`; `do_GET` calls `_api_record` and `_diff`; `_api_record` alone calls `_explain`. `_assays_index` and `_assay_report` (module-level, `server.py` lines 279 and 312, each with a comment block above it) are used only by `do_GET`'s two assay branches.
- The six inline branches of `do_GET`, in its order: `if path == "/api/records":` (with the comment `# Optional ?exclude_sessions=true filter.`), `if path == "/api/bundles":` (with a two-line comment), `if path == "/api/worktree_diff":` (with the trailing comment `# what the agent changed in a session worktree`), `if path == "/api/assays":`, `if path.startswith("/api/assay/"):`, `if path == "/api/resolve_child":` (with the trailing comment `# a delegate ToolResult's child_root -> served name`).
- The `/api/assay/<name>` branch answers 404 through `self.json(res, 404 …)`, so its `API_REFUSED.cause` is `do_GET:<line>` today and becomes the new function's name (the 2026-12-08 decision on the route batch's refusals); no test pins it, and commit 2 adds one. The other branches refuse nothing.
- Two comments outside `server.py` pair `server.py` with the assay helpers: `web/vm/session_controller.ts` line 2495 and `web/vm/types.ts` line 108. `scripts/check_server_refs.py` refuses commit 3 until they name `daemon/runs/routes_records.py`.
- No baseline entry names any of these; no test reads `server.py` as text for them. The new names (`runs_clear`, `record_get`, `records_diff`, `records_list`, `bundles_list`, `worktree_diff_get`, `assays_list`, `assay_get`, `child_name_get`) occur nowhere in the repository.

## the four commits, in this order

1. **The four methods as functions, in place.** `Handler._clear_runs`, `_api_record`, `_diff` and `_explain` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`, `_api_record`'s `self._explain(...)` becoming `_explain(h, ...)`; nothing else changes. `do_POST`'s and `do_GET`'s calls change only their shape. Tests: `test_server_records_bundles.py`, `test_api_record_projection.py`, `test_server.py`, `test_server_security_boundary_110.py`, `test_server_signals.py`. Commit: `server.py: the record routes as functions of the exchange`.
2. **The six inline bodies as functions.** Each branch's body becomes a function placed after the four of commit 1, its body the branch's lines with `self` read as `h` and nothing else changed, its comment made its docstring word for word where the branch has one: `_records_list(h)` (`/api/records`), `_bundles_list(h)` (`/api/bundles`), `_worktree_diff_get(h)` (`/api/worktree_diff`), `_assays_list(h)` (`/api/assays`, docstring `"""GET /api/assays: one row per assay."""`), `_assay_get(h, name: str)` (`/api/assay/<name>`, docstring `"""GET /api/assay/<name>: one assay's arm matrix, or 404 with its error."""`; the branch keeps the `unquote(path[len("/api/assay/") :])` and passes it), `_child_name_get(h)` (`/api/resolve_child`). Each branch keeps its `if` and becomes the call and `return`; the comments it moved leave `do_GET`. Add one test to `tests/test_server_signals.py`: `GET /api/assay/<a name with no assay>` answers 404, and the trace's `API_REFUSED` for it has a `cause` matching `_assay_get:\d+` (read the trace as that file's other tests do). Commit: `server.py: the record list, bundles, worktree diff, assays and child name as functions beside the record routes`.
3. **`daemon/runs/routes_records.py`**, module docstring `"""The record routes: the list and the reads, diffs, bundles, assays, and the runs cleared."""` (94 characters with its quotes). It holds, in `server.py`'s order, `_assays_index` and `_assay_report` with their comment blocks, then the ten functions of commits 1 and 2. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them (`daemon.runs.records`, `daemon.paths`, the kernel's boundary); `App` only under `TYPE_CHECKING` if an annotation names it. The two TypeScript comments named above say `daemon/runs/routes_records.py` in place of `server.py`; change only the path. Tests: those of commit 1 and the new test. Commit: `daemon/runs/routes_records.py: the record routes, from server.py`.
4. **Their interface names.** `server.py` calls nine of them: `_clear_runs` to `runs_clear`, `_api_record` to `record_get`, `_diff` to `records_diff`, `_records_list` to `records_list`, `_bundles_list` to `bundles_list`, `_worktree_diff_get` to `worktree_diff_get`, `_assays_list` to `assays_list`, `_assay_get` to `assay_get`, `_child_name_get` to `child_name_get`, everywhere they appear: definitions, calls, imports, the new test's pattern, a test's expected `where`. `_explain`, `_assays_index` and `_assay_report` are used only inside the module and keep their names. Rename each as a whole word: `_diff` occurs inside other words (`session_worktree_diff`, `worktree_diff_get`), which do not change. Commit: `daemon/runs/routes_records.py: interface names for the record routes`.

## the rules of the move

- Commit 1 changes only signatures, `self` to `h`, and call shapes. Commit 2 changes only the six branches, adds the six functions and the test, and moves the branches' comments into docstrings unchanged in their words. Commit 3 changes nothing in the moved code. Commit 4 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 3, and commit 4 renames it with the function. `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route reports its function's name in `cause`; only the assay 404 changes function, in commit 2.
- The route tables keep their order: `do_GET`'s `/api/records` and `/api/records/by-path/events` branches stay before the `startswith("/api/records/")` branch.
- `daemon/runs/routes_records.py` sits in the `runs` layer: it may import `daemon.runs` modules and anything below, never `daemon.sessions`. `lint-imports` checks it.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring and the two function docstrings this card gives, the docstrings made from moved comments, the new test, the two path changes in comments, and a `# noqa:` code where a check requires one.

If a moved name uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED` and `SERVER_FAULTED` carry the same fields; the assay 404's `cause` names `_assay_get` after commit 2 and `assay_get` after commit 4.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/runs/routes_records.py`

### Files modified

- `server.py`, `tests/test_server_signals.py`, `web/vm/session_controller.ts` and `web/vm/types.ts` (one comment path each), the other test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?(assays_index|assay_report|clear_runs|runs_clear|api_record|record_get|diff|records_diff|explain|records_list|bundles_list|worktree_diff_get|assays_list|assay_get|child_name_get)\b' server.py` prints 0.
- `grep -c 'assay_get' tests/test_server_signals.py` prints at least 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After commit 3, `npm run build` returns 0 (TypeScript comments).

## observation contract

The Supervisor runs these after the sprint, each alone, and `npm run test:py`; you do not.

### UI driving steps

- `records_keys.ts` and `record_open_signals.ts` drive the records pane and open records; `structure_lists_producers.ts` reads a record's projections; `assay_page.ts` lists the assays and opens one; `delegate_pane.ts` resolves a delegate child's name; `npm run gate:daemon-fetch` lists the bundles; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- three `RECORD_OPENED` in order, as `record_open_signals` checks; `API_REFUSED.cause` naming a route function or a `do_*` method.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The record routes and the assay reads live in `daemon/runs/routes_records.py`; `do_GET` and `do_POST` call the nine route functions by their new names; the new test pins the assay 404's `cause`; every command returns its expected code; the four commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: four route methods, two helpers and six inline bodies, about 210 lines.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed, the one `cause` that changes among them.
- [x] Signal contract: no new tag; the assay 404's `cause` change named, covered by the 2026-12-08 decision, pinned by a new test.
- [x] Artifact contract is gradable: a grep on `server.py`, the new test, the comment-path check.
- [x] Observation contract present: the records, projections, assay, delegate and bundle gates, and the fault gate.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module and its tests. Logged in the hand-author log when the sprint closes.

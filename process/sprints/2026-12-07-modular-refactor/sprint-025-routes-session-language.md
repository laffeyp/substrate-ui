---
id: 25
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 25 — the language route and its flight in `daemon/sessions/language.py`

## scope

The language family leaves `server.py`: the language view's route (`GET /api/session/<id>/language`, `Handler._session_language`, 50 lines), the wait it makes (`Handler._wait_for_flight`), and the single flight the requests for one record share (`_LanguageFlight`, `_LanguageFlights`, `LANGUAGE_WAIT_S`, `_empty_language_view`, `_record_bytes`). The two methods become module-level functions of the exchange; all seven move to `daemon/sessions/language.py`; the two names another module calls lose the underscore. The daemon answers every request as before. This is the thirteenth family of batch A7 (the plan's `daemon/sessions/language.py` row, section 3.1, and `BREAKDOWN-2026-12-07-modular-refactor-r5.md`, which moves the flight with its route).

## prerequisites

- 24 (the event-stream routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (the flight at the top of the file, `App.language_flights`, `Handler._wait_for_flight`, `_session_language`, `do_GET`), `daemon/sessions/routes_events.py` (the shape of a moved route module), `tests/test_language_in_child_722.py`, and each file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`: the baseline is 641 passed, 5 skipped, and the Supervisor runs the full suite after you report.

## what the Supervisor checked before this card

- `_wait_for_flight` uses `self.client_hung_up`, `_LanguageFlight`, `_LanguageFlights` and `LANGUAGE_WAIT_S`; `_session_language` uses `self.app`, `self.client_hung_up`, `self.error`, `self.json`, `self._wait_for_flight`, `_empty_language_view` and `_record_bytes`. `do_GET` alone calls `_session_language`; `_session_language` alone calls `_wait_for_flight`.
- `_LanguageFlight` is used by `_LanguageFlights` and `_wait_for_flight`; `_LanguageFlights` by `_wait_for_flight` and by `App`'s field `language_flights: _LanguageFlights = field(default_factory=_LanguageFlights)` (`server.py` line 313); the other three only by the route.
- So after the move, `App` (in `server.py`) needs `_LanguageFlights` and `do_GET` needs `_session_language`: those two lose the underscore. `_LanguageFlight`, `_wait_for_flight`, `_empty_language_view` and `_record_bytes` are used only inside the new module and keep theirs; `LANGUAGE_WAIT_S` has none.
- `tests/test_language_in_child_722.py` pins `"where": "_session_language"` at line 130 and calls `server._record_bytes` at line 198.
- `WORKING_AGREEMENT.md` line 52 says ``` `server.py` `_session_language` calls it ```. `scripts/check_server_refs.py` refuses commit 2 on that line once the new module is tracked, and the plan's rule 8 puts the registry change in the move commit. So commit 2 changes that path, and commit 3 that name: these two edits are the only ones you make in `WORKING_AGREEMENT.md`, by the Supervisor's instruction.
- No baseline entry names these; no other file outside `server.py` names them. The new names `LanguageFlights` and `session_language` occur nowhere in `server.py`, `daemon/` or `tests/`.

## the three commits, in this order

1. **The two routes as functions, in place.** `Handler._wait_for_flight` and `_session_language` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`; nothing else changes. `_session_language`'s `self._wait_for_flight(...)` becomes `_wait_for_flight(h, ...)`, and `do_GET`'s call changes only its shape. Tests: `test_language_in_child_722.py`, `test_language_route_168.py`, `test_language_shift_route_172.py`, `test_session_language_single_flight.py`, `test_reread_endpoints_characterization.py`, `test_server_signals.py`. Commit: `server.py: the language route as functions of the exchange`.
2. **`daemon/sessions/language.py`**, module docstring `"""The language view's route, and the one computation its requests for a record share."""` (89 characters with its quotes). It holds, in `server.py`'s order, each with the comment block directly above it: `_LanguageFlight`, `_LanguageFlights`, `LANGUAGE_WAIT_S`, `_empty_language_view`, `_record_bytes`, then the two functions of commit 1. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. `server.py` imports `_LanguageFlights` for `App`'s field and `_session_language` for `do_GET`. `tests/test_language_in_child_722.py` line 198 calls `language._record_bytes`. `WORKING_AGREEMENT.md` line 52's ``` `server.py` `_session_language` ``` becomes ``` `daemon/sessions/language.py` `_session_language` ```. Tests: those of commit 1. Commit: `daemon/sessions/language.py: the language route and its flight, from server.py`.
3. **Their interface names.** `_LanguageFlights` to `LanguageFlights`, `_session_language` to `session_language`, everywhere they appear except under `process/`, `runs/`, `_deprecated/`, `harness/fixtures/`, `web/vm/signals/`, `BLACKBOARD.md` and `KIT_DIARY.md`: definitions, `App`'s field, calls, imports, `tests/test_language_in_child_722.py` line 130 (`"where": "session_language"`), and `WORKING_AGREEMENT.md` line 52. Commit: `daemon/sessions/language.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only the signatures, `self` to `h`, and the two call shapes. Commit 2 changes nothing in the moved code. Commit 3 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names `_session_language` across commit 2, and commit 3 renames it with the function and the pinned test.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside the route still reports its function's name in `cause`.
- `daemon/sessions/language.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below, never `daemon.runs`. `language_child`, the top-level module the route calls, stays where it is.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one; the `WORKING_AGREEMENT.md` edits are the two named above.

If a moved name uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` names `session_language` after commit 3, as the pinned test will check.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/language.py`

### Files modified

- `server.py`, `tests/test_language_in_child_722.py`, `WORKING_AGREEMENT.md` (line 52 only), the other test files named above if a move reaches them

### Content assertions

- `grep -cE '^class _?LanguageFlights?\b|^LANGUAGE_WAIT_S|def _?(empty_language_view|record_bytes|wait_for_flight|session_language)\b' server.py` prints 0.
- `grep -c 'language_flights: LanguageFlights' server.py` prints 1.
- `grep -c '"where": "session_language"' tests/test_language_in_child_722.py` prints 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not. `npm run test:py` is the Supervisor's too.

### UI driving steps

- `language_lens_bars.ts`, `language_lens_views.ts`, `language_lens_turns.ts`, `language_bar_line.ts` and `language_rule_ellipsis.ts` open the language lens and draw its views; `LANGUAGE_LOAD_SWITCH=on npm run gate:language-load` opens the language view on a large record under load, where the flight is shared; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- the tags each gate checks today, unchanged.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`session_language` and its flight live in `daemon/sessions/language.py`; `App` builds `LanguageFlights`; `do_GET` calls `session_language`; the pinned test and the agreement row follow them; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `KIT_DIARY.md` or anything under `process/`, and in `WORKING_AGREEMENT.md` only line 52 as above. Do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: two route methods and the flight, about 150 lines, three commits.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed, `App`'s field, the pinned test and the agreement row among them.
- [x] Signal contract: no new tag; `where` follows the rename, pinned by the existing test.
- [x] Artifact contract is gradable: greps on `server.py` and the pinned test, the comment-path check.
- [x] Observation contract present: the five lens gates, the language load gate, the fault gate; the full suite by the Supervisor.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, a test and one agreement line. Logged in the hand-author log when the sprint closes.

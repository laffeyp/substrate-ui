---
id: 253
card: orchestration O-36
status: pending
phase: 6
pass_kind: functional
---

# Sprint 253 — App holds complete program owners

## scope

Finish the two-step ownership move: daemon/application.py replaces daemon/app_state.py.
App holds references to the complete program owners built by orchestration/sessions.py,
without inheriting ProgramOwners or wiring domain collaborators itself. App takes the
session folder, turn queue cap and auto-boot choice at construction. Remove
install_registry and the impossible daemon branches for an absent session registry.
Update every actual caller atomically. Preserve listener/startup/shutdown ordering.

## prerequisites

Sprint242 O-36a and sprint237 DM30 closed. Paired base: UI 05e46a55 and substrate 1479ab11. Supervisor supplies green CI
evidence for O-36a before dispatch; do not begin implementation before that message.

## context_files

Read only sdd-kit-3/AGENTS.md, this card, supervisor instructions and relevant source.
The user's reading rule overrides the kit's larger startup list.
- daemon/app_state.py, orchestration/sessions.py and stopping.py
- orchestration/opening/from_manifest.py and applications/one_shot_runs.py
- server.py, daemon/listeners.py, daemon/process.py and actual App importers
- all daemon routes that test sessions is None, including workspace/routes_write.py
- tests/conftest.py, tests/test_server_composition_111.py (actual composition spec;
  the old plan calls it test_composition_root.py), test_reread_language_characterization.py
- tests/orchestration/session/test_session_owners.py and support/registry_build.py
- every actual App/install_registry caller found by git grep, including test fixtures
- tests/test_second_daemon_refused.py, shutdown/queued-turn specs and boot-scan tests
- .importlinter and relevant module-path checks
Read all touched sources in full. Retain existing assertions outside the specifically
retired impossible 503 case. Follow actual imports, not obsolete path assumptions.

## signal contract

### Emits

No new signals. Existing session/run callbacks and shutdown/refusal trace semantics
remain identical. Daemon callbacks stay arguments to the orchestration builder.

### Consumes

Store ownership, selected sessions folder and queue cap, auto-boot choice; existing
callers, HTTP requests, deterministic turns and stop requests.

### Invariants

The real server claims its store and checks/reclaims its socket before constructing
owners, scanning manifests or opening listeners. auto_boot=False in server.main
remains false, and its explicit background scan still follows listener construction.
No second owner/cache/task table, no duplicated callback registration, no delayed
session installation exposed to daemon callers. App has complete sessions/opening
when construction returns. A stopping refusal still prevents work from starting.

## artifact contract

### Files created

daemon/application.py (move plus composition change); a focused
tests/orchestration/session/test_application_owners.py only if existing composition
specs cannot express the construction contract. This card.

Supervisor-approved downward-only complexity entry at
`scripts/baselines/entries/orchestration-O36.json`. Removing the registry guards
lowers `agent_turn` and `session_events` from 11 to 10 each, retiring their two
exceptions. It lowers `session_patch` from 36 to 35, `session_create` from 29 to 28,
`session_turn` from 23 to 22 and `session_file_write` from 15 to 14.
The shared baseline stays unchanged.

### Files modified

orchestration/sessions.py; remove redundant daemon/app_state.py after all callers move.
server.py, daemon/listeners.py, daemon/process.py, actual App importers and session-
absence guards under daemon/. .importlinter follows the module rename. Update actual
install_registry/App call sites in tests/conftest.py, tests/_quit_lock_holder.py, tests/test_*.py and the affected
tests/orchestration/ files (including session owner, stopping, driver-profile and
command-line served-daemon fixtures). Edit only call sites actually affected by this
constructor transition. No blind replacement of test assertions or unrelated naming.
Supervisor owns registry and planning docs. No baseline increase. Report new needed
scope before edits, especially tooling paths that mention the old module.

### Content assertions

Spec first: constructing App with an isolated folder yields complete shared owners,
two instances share no mutable state, auto_boot False avoids hydration until requested,
and an explicitly supplied queue cap reaches the one TurnQueue. Red commit then fix.
Use existing runtime specs to preserve turn/stop behavior and callback identities.

App no longer subclasses ProgramOwners; its fields reference owners built once by
orchestration. Remove install_registry from all tracked Python source. The transitional
ProgramOwners installation method moves into complete construction; do not create
another externally visible initialize/install step under a different name.
Keep Sessions' standalone test construction supported where callers deliberately
supply a topology factory. Use current Parnas ownership: daemon-specific CLI pty and
assay cache state remains in the daemon until its already-planned later moves.

No lambda or cast in daemon/application.py. No sessions is None branch in daemon.
Delete only the no-registry 503 case from test_reread_language_characterization;
retain its unknown-session 404 and exact trace assertion for that remaining case.
Tests pass their actual scratch sessions folder into App, preserving preboot fixture
configuration and test isolation. Never default a scratch fixture onto the real store.
Don't turn every test into a broad new integration test; preserve existing coverage.
New modules have one descriptive header, full-word new names, under 500 lines at 100 columns.
Keep legacy moved names and their baseline counts stable until naming cards.

### Command exit codes

- Focused construction regression: expected failure before, 0 after.
- Existing composition, owner-sharing, second-daemon refusal, language unknown-session,
  relevant boot-scan and shutdown/queued-turn specs: 0.
- PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts
  --base 05e46a55 --run: 0. Record selected count, skips/deselections.
  Live model checks remain stage-end obligations, not passes here.
- `uv run --project ../substrate mypy --no-incremental server.py daemon orchestration command_line`: 0, the uncached CI build type check.
- lint-imports and normal hooks/diff check: 0.
- git grep install_registry -- '*.py'; git grep 'sessions is None' -- daemon;
  grep -nE 'lambda|cast\(' daemon/application.py: expected no matches.
No full local suite or Electron packaging/gate set. Every merge still gets full CI.

## observation contract

The existing real-server second-daemon test must still show the second daemon refusing
before unlink/scan, while the first socket answers and its live session survives.
Deterministic composition/stop specs must show shared responder cache, session ending,
queued work refused after stop and registered cleanup callbacks. Capture concrete
assertions and existing trace outcomes; do not claim product behavior from static
imports alone. No paid/live provider needed.

## done criteria

App is complete at construction, all actual callers moved, absent-registry branches
and installation API gone, behavioral and import checks pass without changing the
server's store ownership or boot ordering. Supervisor integrates and closes after CI.

## notes

This is inherently an atomic constructor API transition through about 95 Python files;
most changes are caller adaptation. Use a larger builder for ownership and fixture
ordering, but do not broaden the concept. Plan scope must explicitly include
orchestration/sessions.py before dispatch because that is the transitional method's
actual owner after O-36a. O-37 may land independently; preserve its queue-cap import
if present in the supplied base.

## self-review checklist

- [x] One constructor transition with complete owner state.
- [x] Actual current composition spec path and first-read sources declared.
- [x] Store claim, startup and stop ordering explicitly preserved.
- [x] Only impossible no-registry behavior retired; all other assertions preserved.
- [x] Atomic caller scope justified; minimal selected checks and runtime observations.

## where to work

Only the paired supervisor-assigned worktree. Explicit staging, normal hooks, push
commits, no merges or bypasses. Report red/green evidence, commands/exits, owner/state
changes and six-category Rubber Duck Pass in this card. Leave pending, one-shot report
then stop. Supervisor owns registry/blackboard, reviews and integrates.

## Signal Report — O-36

The builder used UI `05e46a55` and substrate `1479ab11` after the supervisor reported
four green O-36a jobs in CI run `49207882547`. Only the UI worktree changed. The card
remains pending supervisor review and integration.

### Ownership and callers

- `daemon/application.py` replaces `daemon/app_state.py`. App requires the selected
  sessions folder and passes it with the cap, boot choice, interpreter and daemon
  callbacks to one ProgramOwners. App keeps those owners by reference. The CLI
  lock, pty sessions and assay cache still belong to each App.
- `orchestration/sessions.py` constructs Sessions with that same set of owners,
  passes its catalog and ending to ProgramStop and registers the two background
  cleanups once. OneShotRuns looks up the same catalog when a composite starts.
  Standalone Sessions still accepts a topology factory.
- `server.py` still claims the store, checks the default and selected sockets and
  reclaims a stale selected socket before creating App. It supplies the configured
  queue cap and `auto_boot=False`. The scan thread starts after the Unix
  socket attempt, TCP listener construction and the server's startup signals.
- The imports and layer contract follow the move. Session and workspace routes
  use the catalog directly. This also removes the conditional lookup in
  `daemon/workspace/routes_read.py`. Missing manifests keep their original
  answers. Stopping still refuses work.
- Across 90 test files, the shared App fixture uses the test's `tmp_path`. Callers
  using a subfolder, a different cap or manual boot construct with those choices.
  Tests seeding manifests create App after writing them. The lock holder in
  `tests/_quit_lock_holder.py` starts its watcher on the fully constructed server App.
- `tests/test_end_interrupts_running_turn_107.py` and
  `tests/test_server_session_interrupt.py` patch the public
  `orchestration.sessions.topology_from_manifest` before constructing App.
  The test adapters accept the opening, manifest and first turn. Construction binds
  the opening once on the shared dispatcher. This addresses the review finding that
  server tests must respect the dispatcher's private state. The two standalone
  cases in the first file still use `make_registry` with their own factories.
  `tests/test_session_tasks_endpoints_105.py` uses the constructed sessions and
  their registered cleanups. None of these three fixtures replaces a registry.
- A Python AST comparison of 1,406 base assertions in the touched test files
  found 1,403 unchanged. The prior pre-installation assertion now requires complete
  sessions. The absent-registry language 503 and its trace row were retired.
  The unknown-session 404 and its exact one-row refusal trace remain.

### Command results

- `uv run --project ../substrate pytest -q tests/orchestration/session/test_session_owners.py tests/test_server_composition_111.py::test_two_apps_share_no_state`
  exited 1 before implementation. All three failed with constructor TypeErrors
  for the folder or queue cap. Red commit `51c8959d` passed normal hooks and pushed.
  The same command exited 0 after implementation with `3 passed in 1.28s`.
- The first source commit attempt exited 1. Ruff rejected a production assertion
  (S101), and the complexity hook required all six reductions listed in the scope.
  ProgramOwners now raises RuntimeError if its own Sessions lacks an opening.
  The supervisor approved the per-card reductions, with no shared baseline change
  or increased allowance. `uv run --project ../substrate python scripts/check_complexity.py`
  exited 0 with no output. The corrected source commit `b9718726` passed all
  applicable normal hooks and pushed with exit 0.
- The following focused run exited 0 with `91 passed in 32.20s`. The trace counted
  30 SESSION_CREATED, 22 TURN_ACCEPTED, 11 API_REFUSED, one SESSION_ENDED, one
  MODEL_PROBE_FAILED and one SERVER_FAULTED. The shutdown fixture deliberately
  raised its per-session failure and still ended the other session.

```bash
TRACE_PRINT=1 uv run --project ../substrate pytest -q \
  tests/orchestration/session/test_session_owners.py \
  tests/orchestration/registry/test_boot_scan_{concurrent,restart}.py \
  tests/orchestration/stopping/test_work_refused_while_stopping.py \
  tests/test_{server_composition_111,second_daemon_refused}.py \
  tests/test_{session_registry_boot_scan_preserves_ended,server_daemon_shutdown}.py \
  tests/test_{server_shutdown_skips_fresh_sessions,shutdown_interrupts_running_turn_101}.py \
  tests/test_{quit_queued_turn_699,quit_clocks_519,quit_stops_runs}.py \
  tests/test_{server_session_queue_cap,server_signals}.py \
  tests/test_reread_language_characterization.py::test_language_of_an_unknown_session
```

- `uv run --project ../substrate pytest -q tests/orchestration/command_line/test_chat_signals.py`
  exited 0 with `5 passed in 7.86s`, including the served-daemon helper.
- `PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 05e46a55 --run`
  exited 0 for 128 Python test files, with no TypeScript specs or gates selected.
  The summary was `673 passed, 5 skipped, 1 xfailed in 353.72s`, zero deselections.
  The five opt-in live-driver tests were skipped. The strict expected failure
  covers editing an ended session in `tests/orchestration/registry/test_append_event.py`.
  The selector started after the caller migration and before the S101 and
  complexity hook corrections. The selected file count stayed at 128. The
  constructor command exited 0 with `3 passed in 1.31s` after the opening check
  changed. Uncached mypy and lint-imports also passed again.
- After the selector, the supervisor requested the public topology patch described
  above. The focused rerun below exited 0 with `12 passed in 5.80s`. Ruff check
  also exited 0 for the two corrected test files.

```bash
uv run --project ../substrate pytest -q \
  tests/test_end_interrupts_running_turn_107.py tests/test_server_session_interrupt.py \
  tests/orchestration/session/test_session_owners.py \
  tests/test_server_composition_111.py::test_two_apps_share_no_state
```

- `uv run --project ../substrate mypy --no-incremental server.py daemon orchestration command_line`
  exited 0 with `Success: no issues found in 166 source files`.
- `uv run --project ../substrate lint-imports` exited 0 with `Contracts: 6 kept, 0 broken`.
- `git grep install_registry -- '*.py'`, `git grep 'sessions is None' -- daemon` and
  `grep -nE 'lambda|cast\(' daemon/application.py` each exited 1 with no matches.
  `git diff --check 05e46a55` exited 0 with no output.
- No local full suite, packaging or Electron gate run. Live-model verification
  remains a stage-end obligation.

### Runtime observations

The second process exited 1 with the store named in its refusal, no port banner
and no STORE_SCANNED. The first process kept the socket inode, unchanged running
manifest, live turn and driver. Its socket answered both the applications and
session reads. A different unlocked store pointing at the live socket acquired
no sessions folder. A replacement daemon reclaimed the killed owner's stale socket.

The deterministic turn used the responder context cache by identity. The stop
ended one session with no failures. Task and run cleanup each fired once for that
session. The manually booted catalog was empty until its explicit scan restored
the ended manifest. Automatic boot restored it at construction. Under a held
lock a queued turn built no event, and a queued POST got HTTP 503 with
`the daemon is shutting down` and exactly one UserMessage left on the record.
Both awaited and background application quits produced APPLICATION_RUN_STARTED
followed by APPLICATION_RUN_FINISHED with status `finalised`. The lock-holder
subprocess exited within the hard deadline, left no stand-in alive and kept the
held run's record whole through RUN_FINALISED.

### signal_trace and Rubber Duck Pass

An isolated `uv run --project ../substrate python` probe using `tests/_quit_daemon.py`
exited 0. It waited for the scan, created a deterministic flat session, posted
one turn, read an unknown session's language, sent SIGTERM and verified the ended
manifest. Its complete server JSONL sequence was as follows.

1. SERVER_STARTED reported port 63686.
2. TRACE_OPENED named the server process.
3. STORE_SCANNED found zero sessions with zero parked, interrupted, ended or
   skipped entries in 0 ms.
4. SESSION_CREATED named `s_4f89e05d0b9247a6a17360da`, driver `deterministic`,
   workspace shape `flat` and continued_from `none`.
5. TURN_ACCEPTED named that session, index 0, zero attachments and zero by reference.
6. API_REFUSED named area `language`, status 404 and cause `session_language:22`.
7. SERVER_STOPPED reported one ended, zero skipped and zero failed.

| Category | Observation and disposition |
| --- | --- |
| Missing pair | None. Startup and stop were present, and both run tests paired start and finish. |
| Order violation | None. One scan followed startup. The refused second process never scanned. |
| Vocabulary gap | None. Existing signals covered the observed behavior. |
| Payload anomaly | None. The turn used the created ID and shutdown matched the ended manifest. |
| Timing surprise | None. Manual boot waited for the scan and the queued turn never began. |
| Tone trace | None. The unknown-session and stopping responses kept their tested wording. |

No signal changes or unresolved observations.

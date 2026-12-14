---
id: 242
card: orchestration O-36a
status: closed
phase: 6
pass_kind: rewrite
---

# Sprint 242 — build the program's owners once

## scope

Move the program-owner wiring from daemon/app_state.py into orchestration/sessions.py.
Build each owner once, in order, with its collaborators. Keep App's field names and
install_registry interface working until O-36, the next card, removes that API.

## prerequisites

Sprint 236 closed; prior sprints 227 and 229 already landed. First-wave O-36a precedes
O-36, daemon DM0 and the remaining DM9 cards. The Stage 6 ending-message card changes
session triggers only and does not conflict with this card.

## context_files

Read only kit AGENTS.md, this card, supervisor instructions and relevant source. User
overrides broader kit startup: no BLACKBOARD, WORKING_AGREEMENT or planning archive.
- daemon/app_state.py, server.py (read-only startup ordering)
- orchestration/sessions.py, opening/from_manifest.py, stopping.py
- orchestration/applications/one_shot_runs.py, records/record_tail.py
- orchestration/background_work.py, drivers/responders.py, language/views_cache.py
- tests/test_server_composition_111.py
- tests/orchestration/applications/test_one_shot_runs_report.py
- tests/orchestration/tools/test_run_topology.py
- tests/orchestration/stopping/test_program_stop.py, test_runs_in_their_windows.py,
  test_work_refused_while_stopping.py

## signal contract

No new vocabulary or behavior. Preserve report_run_faulted, report_run_started,
report_run_finished, report_session_created and report_model_probe_failed callbacks
as daemon-supplied arguments. Preserve stopping refusal: _refuse_while_stopping remains
a daemon callback. No new turns/background work start once stopping has begun.

## artifact contract

Modify daemon/app_state.py, orchestration/sessions.py, opening/from_manifest.py,
stopping.py, applications/one_shot_runs.py. Add
tests/orchestration/session/test_session_owners.py. Update constructor call sites in
the named context tests only as required by changed constructor signatures; preserve
their behavioral assertions. A discovered additional caller is reported before edit.
This card and per-card baseline relocations/reductions under
scripts/baselines/entries/orchestration-O36a.json are allowed. No baseline increase.
Supervisor owns canonical registry updates.

Fields first: keep exactly one SessionOwners declaration, in opening/from_manifest.py.
ProgramStop takes the catalog and SessionEnding it reads as arguments, removing its
duplicate SessionOwners. SessionOpening drops context_cache and reads
responders.context_cache. OneShotRuns drops injected tail_seq and reads the record tail
through orchestration/records/record_tail.py. Update tests that injected it to use the
real owner or patch the owning module's public function as appropriate.

Functions second: sessions.py is the single program-owner builder, each collaborator
built once. Resolve the opening/session dependency by Sessions passing itself to the
SessionOpening it builds, rather than daemon lambdas and cast. App calls this builder
instead of independently wiring owners, while install_registry and field names remain
usable until the next card. Preserve custom base, queue capacity and auto_boot behavior.
Do not rename app_state.py or remove install_registry/None branches in this card.
Do not add parallel cache/state owners or blanket forwarding surfaces.

Pin actual object identities in the new owner spec, including responders and its cache,
session catalog, opening, stop collaborators, task/run tables and end cleanup wiring.
Exercise construction and one deterministic session/stop path so an uninitialized
owner cannot pass a shape-only test. Preserve the exclusive store claim before registry construction and the existing
listener and background scan order in server.py. Use scratch stores and deterministic drivers only.

Keep new/changed modules below 500 lines at 100 columns except existing baselined files,
whose allowances cannot grow. Full-word new names, module headers only. No dependencies.

## observation contract

The new ownership spec checks that every shared collaborator is the same actual object.
Existing composition, application-report, tool-run and stopping specs preserve outcomes,
callbacks and refusals. Report exact constructor/wiring evidence and a deterministic
session start/stop result. No real store, installed app, signed-in driver or remote model.

## command exit codes

New owner spec plus the six named existing context specs: 0. Run only directly affected
specs, not the whole daemon/orchestration suites; full suites belong at stage end.
`git grep -nP 'class SessionOwners' -- orchestration` prints exactly one declaration.
`../substrate/.venv/bin/lint-imports`: 0. Required normal hooks and changed-file checks: 0.

## done criteria

One ownership builder in orchestration, identities proven, duplicated protocol/cache
parameter/tail callback gone, App compatibility preserved, targeted behavior unchanged.

## self-review checklist

- [x] One ownership composition change, separate from App API removal in O-36.
- [x] Several owners/callers are required by the same constructor change.
- [x] Object identity and real deterministic behavior are verified.
- [x] Signals and shutdown refusal remain daemon callbacks.
- [x] Minimal tests; broad suites deferred to stage integrator.

## where to work

Only paired card/session-owners worktrees named by supervisor. Report the selected
initialization order before implementation, then continue unless corrected. Commit
fields and wiring in reviewable steps where intermediate hooks permit. Push every
commit with normal hooks; no merge, hook bypass, shared reset or stash. Commit this
card with report, leave pending. Report necessary scope extensions before extra edits.

## approved scope extensions

The supervisor approved moving sessions one layer above applications and stopping
in .importlinter to allow the composition root to construct both. All other boundaries
remain in force. No ignores or baseline changes were needed.

Nine additional tests captured the opening before installation or supplied a registry
outside the stop and cleanup wiring. Their setup now uses install_registry. Tests for
quit timing and interruption still use their own dispatcher factories. Assertions remain
unchanged. The nine paths under tests/ are

- test_background_tasks_daemon_103.py
- test_old_tilde_workspace_159.py
- test_quit_clocks_519.py
- test_quit_queued_turn_699.py
- test_server_shutdown_skips_fresh_sessions.py
- test_session_registry_boot_scan_preserves_ended.py
- test_session_registry_first_turn_uses_run.py
- test_session_tool_suite_composition_228.py
- test_shutdown_interrupts_running_turn_101.py

## signal report

Pending supervisor review. Both code commits were pushed to card/session-owners
with normal hooks and exit 0.

- 0cb0246d removed the extra opening cache field and the one-shot tail callback.
  Opening reads responders.context_cache. Awaited runs read record_tail.tail_seq.
- 73fe771d moved program construction to orchestration/sessions.py, updated the
  stopping arguments and test setup, and added the ownership spec.

App calls ProgramOwners with the interpreter environment, five reporting functions
and its stopping refusal. ProgramOwners builds the application and record catalogs,
language children and views, driver versions and probe, responders, background work,
one-shot runs and the stop claim. Installation constructs the selected store's owners.
Sessions passes itself to SessionOpening before binding the dispatcher's topology
factory. The dispatcher is only used after construction. The same stop claim receives
the catalog and ending, and the background owner registers both end callbacks.

The new tests check identity across the opening, topology factory, catalog, stop,
language views, responders, cache, task and run tables, and all reporting and refusal
callbacks. They verify a custom base and capacity 7. The deterministic first turn
used the shared context cache. The stop ended one session with zero failures and
called each real cleanup once. The ended manifest reloaded both by explicit scan
and by automatic boot. The pre-install opening is now None until install_registry.
Callers that need an opening or shutdown sweep must use the installer. O-36 owns
removal of this temporary two-step App interface.

The supervisor corrected the startup wording against server.py. The store claim
precedes construction. Installation uses auto_boot=False. Unix serving, when
available, begins before the scan thread starts, followed by TCP serve_forever.
server.py is unchanged.

### checks

The focused command exited 0 with 76 passed in 16.88s.

```sh
../substrate/.venv/bin/python -m pytest -q tests/orchestration/session/test_session_owners.py tests/test_server_composition_111.py tests/orchestration/applications/test_one_shot_runs_report.py tests/orchestration/tools/test_run_topology.py tests/orchestration/stopping/{test_program_stop,test_runs_in_their_windows,test_work_refused_while_stopping}.py tests/test_{background_tasks_daemon_103,old_tilde_workspace_159,quit_clocks_519,quit_queued_turn_699,server_shutdown_skips_fresh_sessions,session_registry_boot_scan_preserves_ended,session_registry_first_turn_uses_run,session_tool_suite_composition_228,shutdown_interrupts_running_turn_101}.py
```

The first `npx tsx scripts/smallest_test_set.ts --base a95be77a --run` selected
a local Ollama fixture. I interrupted it after it reached that fixture, exit 1
with 105 passed and one expected failure. The supervisor confirmed that live
model cases belong at stage end. The filtered selector below exited 0 with
466 passed, 3 deselected and 1 expected failure in 88.08s. The existing expected
failure concerns edits to ended sessions in test_append_event.py (O-18).

```sh
PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base a95be77a --run
```

Each command below exited 0. The search found only opening/from_manifest.py
line 44. Import-linter kept six contracts with zero broken. The diff was clean.
Ruff passed and reported 19 files already formatted.

```sh
git grep -nP 'class SessionOwners' -- orchestration
../substrate/.venv/bin/lint-imports
git diff --check a95be77a
git diff --name-only a95be77a | grep '\.py$' | xargs ../substrate/.venv/bin/ruff check
git diff --name-only a95be77a | grep '\.py$' | xargs ../substrate/.venv/bin/ruff format --check
```

### Rubber Duck Pass

The session creation callback received the new manifest. A deterministic turn ran,
the stop claim succeeded and the sweep ended the session. The application-report
tests observed one start and one finish for successful runs, the fault callback
for abandoned failures, and no start for refused work. The refusal tests allowed
the sweep's own end turn. No missing pairs, order violations, vocabulary gaps,
payload anomalies, timing surprises or tone changes appeared in these checks.
No new vocabulary was required. Full suites remain with the stage integrator.

## Supervisor integration review

Read the complete ownership implementation, opening/one-shot/stop changes and test
adaptations. Independently ran the owner-sharing, composition, ProgramStop and
stop-refusal checks:25 passed, exit0. Builder's selected deterministic run passed466
with3 deselected and1 existing xfail; its76 focused checks passed. SessionOpening
holds the actual Sessions instance, uses the responder-owned cache and shares the
background tasks/runs; ProgramStop receives catalog/ending references, OneShotRuns
reads the public record-tail owner. Existing test assertions remain apart from
required constructor setup. Daemon startup ordering is unchanged in this card.

Canonical rows updated for ProgramOwners, opening, responder construction, the
stop's collaborators and direct tail reads; the prior agreement is archived.
Temporary App inheritance/install_registry remains explicitly for O-36. Its next
plan/card now includes orchestration/sessions.py, the installation method's actual
owner, and the real composition spec path. CI pending; card remains open.

## Supervisor CI correction assignment — 2026-12-13

Integration419d7b0f CI49206839106 web job failed its Build step only:
`orchestration/sessions.py:91: error: Cannot determine type of "ending" [has-type]`.
The whole-tree hooks, client coverage specs and harness library specs passed.
Complete web log: /tmp/stage6-ci-49206839106-web.log.

Fresh correction builder: read this card, kit AGENTS, orchestration/sessions.py,
orchestration/stopping.py and relevant type/config declarations. Reproduce with
`uv run --project ../substrate mypy --no-incremental server.py daemon orchestration
command_line` before editing; this is the CI build's type-check input without cache.
Resolve the construction-cycle type inference explicitly, without type-ignore, cast,
Any, baseline growth or runtime wiring changes. Expected scope is an annotation on
the actual owning field, not duplicate state. Allowed writes: orchestration/sessions.py
and this correction report only. If the failure needs more, report before editing.

Afterward run the same uncached type check (exit0), the focused
tests/orchestration/session/test_session_owners.py (exit0), and diff check. No broad
runtime suite or gates. Normal hooks, explicit staging and push are required.
Use only paired card/session-owners-types worktrees, based on419d7b0f/1479ab11.
Leave card pending, report exact red/green evidence and commit, then stop. Supervisor
reviews and integrates; no further integration can proceed until CI is green.

### Correction report — 2026-12-13

Reproduced the CI failure before editing with the exact uncached command: it reported
`orchestration/sessions.py:91: error: Cannot determine type of "ending" [has-type]`.
Annotated the owning `Sessions.ending` field as `SessionEnding`. Construction and
runtime wiring are unchanged; no cast, ignore, Any, or baseline change was used.

The same uncached mypy command exited 0 (`Success: no issues found in 166 source
files`). `../substrate/.venv/bin/python -m pytest -q
tests/orchestration/session/test_session_owners.py` exited 0 (2 passed). Diff check
and required normal hooks are recorded with the correction commit.

### Supervisor correction review

Reviewed fcc3be0e: only the explicit Sessions.ending annotation and necessary line
wrapping changed in source; the constructor call and collaborators are identical.
Independently ran the uncached CI mypy input on the integration merge: exit 0,
166 files passed. CI 49206839106 completed with server, audit and secrets passing;
the sole failure was this now-reproduced type inference error in web Build. The
card remains pending until the repaired integration CI passes.

## Supervisor close

Repaired integration05e46a55 passed CI49207882547: server, web, audit and secrets.
Dual and observation contracts pass with the focused evidence above. The only
Rubber Duck finding, owner-field type inference, is resolved by the explicit type;
runtime construction and callback identities remain unchanged. Sprint242 closed.

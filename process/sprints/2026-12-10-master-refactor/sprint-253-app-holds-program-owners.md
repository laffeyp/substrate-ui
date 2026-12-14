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

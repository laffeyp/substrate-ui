---
id: 239
card: orchestration O-40
status: pending
phase: 6
pass_kind: functional
---

# Sprint 239 — an ending message does not start the model

## scope

Implement the Stage 6 O-40 row: one predicate identifies a message that ends a session.
The model does not run for /exit, /exit after a setting change, or a message past the
turn cap, including the skill-completion path. Session termination reasons remain correct.

## prerequisites

Sprint 236, master store-1.

## context_files

Read only kit AGENTS.md, this card, additional supervisor instructions and relevant
source. This overrides broader kit startup reading.
- orchestration/session/triggers.py, trigger_inputs.py, topology.py, config.py, views.py
- orchestration/vocabulary/kinds.py
- tests/orchestration/session/test_session_scripted_record.py
- tests/orchestration/session/test_scripted_session_declaration.py
- tests/orchestration/session/test_session_producers.py
- tests/orchestration/fixtures/session_ci_topology.py; scripts/gen_ci_records.py

## signal contract

### Emits

No new tag or event kind. After an ending UserMessage, no model ProducerStarted,
PromptComposed or ModelReply is emitted. SessionEnded still carries user_exit or
turn_cap as appropriate, followed by RunFinalised.

### Consumes

UserMessage, continued-message status, the current turn number, max_turns, pending
settings and skill/model producer completion events.

### Invariants

Ordinary messages and continued turns retain their behavior. End decisions remain in
the session topology rather than being duplicated in routes or command-line callers.
Preserve the intended reason when /exit and the turn cap coincide.

## artifact contract

### Files created

- orchestration/session/ending_message.py
- tests/orchestration/session/test_session_exit_no_model_call.py

### Files modified

- orchestration/session/triggers.py
- orchestration/session/topology.py only if its trigger argument wiring must follow
- tests/orchestration/fixtures/records/session/ci_mode.record/
- tests/orchestration/fixtures/records/daily/ci_mode.record/ if the same CI session
  topology regenerates it with the intended change
- Existing named session specs only where their old assertions explicitly count
  the unwanted model call, with the precise reason documented.

### Content assertions

- Commit failing runtime tests first for plain /exit, a setting change then /exit,
  and message max_turns + 1. Prove the model is not invoked, not just that a reply is
  hidden. Include the skill path past the cap and an ordinary-turn control.
- ending_message.py owns ends_session(context, max_turns). It identifies non-continued
  /exit or a turn past the cap, using the current turn's message even when context.event
  is a producer-completion event.
- end_on_exit_trigger and end_on_turn_cap_trigger use the shared decision while keeping
  their reasons correct; model_on_message_trigger, model_on_prompt_trigger and
  model_on_skill_trigger start only if it is false.
- Facts already contain config; avoid introducing another copy of max_turns state.
- Regenerate the CI session record with the existing generator and inspect the event
  diff. The generator also writes daily and application fixtures; retain only fixtures
  whose actual session behavior changes, documenting each, not incidental files.
- No fixture edit hides another change. Do not weaken golden checks, expected-failure
  lists or baselines.
- Under 500 lines at 100 columns, full-word names; one descriptive module header only,
  plus tool directives and command help where applicable.

### Command exit codes

Minimal checks:
1. New regression test file: nonzero before fix, 0 afterwards.
2. The three named existing session spec files: 0.
3. substrate replay --level 2 on regenerated affected records: 0 with matching replay.
4. Normal commit hooks and targeted changed-file checks: 0.
No full daemon/orchestration/Python suite, Electron gates or packaging.

## observation contract

Run actual scripted sessions with a counted deterministic responder. Capture each ending
UserMessage and the following events; assert no model producer or reply after that
message and SessionEnded with the expected reason. Read regenerated fixture differences
and report removed calls and preserved normal turns. No paid/signed-in model.

## done criteria

Every termination path is red first and green after the shared predicate, ordinary
turns still call the model, and regenerated records replay unchanged at level 2.

## notes

The current model_on_message_trigger checks continued/skill/settings but not ending;
model_on_prompt_trigger and model_on_skill_trigger likewise lack the ending guard.
SessionFacts.config supplies max_turns. The generator currently emits both session
and daily using the same ci_session_topology, so inspect both rather than leaving a
stale duplicate fixture. Supervisor owns the new module's registry row.

## self-review checklist

- [x] One concept: no model call for a session-ending message.
- [x] Runtime failures before fix and normal-turn control.
- [x] Existing event vocabulary preserved.
- [x] Owner, trigger callers, tests and affected fixtures are one change; supervisor
  records the file-count exception.
- [x] Minimal checks only.

## where to work

Use only the supervisor-assigned paired worktree. Push each commit, including the
intentional red test commit. No merging, --no-verify, baseline increases, shared-file
edits or edits in other worktrees. Stage explicit paths.

## signal report

Report red/green commits, commands/exits/counts, event evidence, exact fixture changes
and Rubber Duck Pass. Do not close the card. One card, then report and stop.


## builder report and supervisor review — 2026-12-13

Red commit 4db5473ac9fdd8ad3beb27b201b2c28415fed185; green commit
2a469229990ffdf6ebc81491243307ac4ed30bf8. Both pushed with normal hooks.
The shared ending_reason/ends_session decision protects the direct message, prompt
completion and skill completion model triggers. An /exit beyond the cap ends once
with user_exit. Continued history is excluded. Ordinary opening turns still invoke
the model. The canonical home is orchestration/session/ending_message.py.

The new regression file failed before the fix (5 failures, 1 control pass). Initial
invalid length labels were corrected to supported terse/full values; the corrected
spec reproduced those same failures against the pre-fix implementation. Green:
`../substrate/.venv/bin/python -m pytest -q --tb=short tests/orchestration/session/test_session_exit_no_model_call.py tests/orchestration/session/test_session_scripted_record.py tests/orchestration/session/test_scripted_session_declaration.py tests/orchestration/session/test_session_producers.py`
exited 0, 18 passed. Changed-file Ruff lint/format, diff checks, normal hooks and pushes
all exited 0. Supervisor read the production diff and regression spec and independently
ran the six new cases: exit 0, 6 passed in 0.36 seconds.

The existing five-topology generator ran in scratch. The three application records
remained equivalent and were not copied. Session and daily records each changed from
50 to 44 frames; their normalized prefix through /exit at seq 37 remains identical.
Removed: model and return trigger firings, model start/completion, PromptComposed and
ModelReply. Both level-2 replay commands exited 0, each verifying 44 frames/10 decisions.
The committed sequence spec now requires exactly two ModelReply events.

Observation and Rubber Duck Pass: ending UserMessage at seq 22 in each regression.
Plain /exit: SessionEnded user_exit seq 25, RunFinalised seq 28. Settings terse to full
then /exit: SessionChanged 26, PromptFragment 27, prompt completion 28, SessionEnded
user_exit 30, RunFinalised 33. Turn cap: SessionEnded turn_cap 25, RunFinalised 28.
Skill past cap: PromptFragment 26, skill completion 27, SessionEnded turn_cap 29,
RunFinalised 32. /exit past cap: only user_exit at 25, RunFinalised 28. No model start,
prompt, reply or responder invocation follows the ending message, including when queued
work is drained. Imported /exit leaves the first live turn available and yields one
reply. Extra calls and competing end reasons on red are resolved here; no outstanding
missing-pair, ordering, vocabulary, payload, timing or tone anomaly was observed.

Pending integration and CI. No full local suite ran.

## selected verification supplement

Supervisor interrupted the initially unfiltered selector (exit 130; not a pass).
`PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 0a5610a0 --run`
then exited 0: 605 passed, five skipped, 25 deselected, one existing xfail, 85.51s.
Log /private/tmp/card-ending-message-selected-tests-deterministic.log. Live local-model
checks are excluded at card level and remain in stage-end verification.

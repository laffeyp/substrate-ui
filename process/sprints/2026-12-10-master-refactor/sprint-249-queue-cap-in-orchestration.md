---
id: 249
card: orchestration O-37
status: pending
phase: 6
pass_kind: move
---

# Sprint 249 — the turn queue's configured cap belongs to orchestration

## scope

Move load_daemon_config, the sole remaining function in daemon/sessions/lifecycle.py,
to orchestration/turns/queue_cap.py. Server calls the new owner and passes the configured
cap to Sessions. Preserve parsing, defaults, diagnostics and queue behavior exactly.

## prerequisites

O-1 and DM30 (sprint 237) are closed. This precedes daemon DM0's folder moves.

## context_files

Read only kit AGENTS.md, this card, supervisor instructions and relevant source. User
overrides broader startup reading: no BLACKBOARD, WORKING_AGREEMENT or archives.
- daemon/sessions/lifecycle.py and server.py's loader import/call
- tests/test_server_session_queue_cap.py
- orchestration/turns/queue.py, state_folders.py
- substrate public substrate_home and describe_error exports
- Relevant per-card baseline entry schema if any allowance needs relocation

## signal contract

No new signals. Queue admission still returns the same immediate 429 when full, and
completion frees a slot. Missing/malformed config still uses cap 4; a valid positive
configured cap is respected, with existing diagnostic behavior unchanged.

## artifact contract

Create orchestration/turns/queue_cap.py and tests/orchestration/turns/test_queue_cap.py.
Delete the now-empty daemon/sessions/lifecycle.py after moving its only function.
Modify only server.py's import/call and tests/test_server_session_queue_cap.py to remove
the three moved config tests and unused import. This card/report and necessary existing
allowance relocations in scripts/baselines/entries/orchestration-O37.json are allowed.
Supervisor owns canonical registry. Report additional callers before edits.

Use public substrate_home and describe_error from substrate, never substrate_boundary.
Preserve the loader's return shape and semantics; avoid unrelated parser validation,
renaming passes or queue refactors. The three existing test_config_* cases move intact
to the new spec; the three HTTP/admission tests stay intact for DM0. Compare moved
function/test bodies with only import qualification changes explained in report.
`git grep -n load_daemon_config -- daemon` must print nothing. Remove the empty old
module rather than leave a compatibility forwarding alias. No allowance grows.
New files under 500 lines at 100 columns, full-word new names and descriptive header only.

## observation contract

Run all six existing behaviors in their resulting two test files: custom value, missing
file and malformed config, immediate over-cap refusal and slot reuse. Preserve exact
test assertions and deterministic scratch workspace/process setup.

## command exit codes

Focused two test files: 0. Import-linter: 0. Required deterministic selector:
`PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 02650ecf --run`
exits 0. Normal hooks and changed-file checks: 0. No full suite or broad gates beyond
the required selector's direct dependencies. Report selector counts and skipped tests.

## done criteria

One loader in orchestration, no daemon copy or forwarding alias, six original behaviors
and assertions retained, public imports, tests and contracts pass.

## self-review checklist

- [x] One ownership move, not config behavior change.
- [x] Three config tests move; three HTTP tests remain.
- [x] Public dependencies verified, no vocabulary growth.
- [x] Source, caller and test paths are one move's required files.
- [x] Selector and targeted checks only; full verification at stage end.

## where to work

Only paired card/queue-cap-owner worktrees. Push every commit with normal hooks; no
merge, bypass, shared reset or stash. Report extra scope before editing. Commit card
and report pending. One shot: final report then stop.

## signal report

Commits, exact commands/exits, moved-body comparison, six behavior checks and selector
result. Rubber Duck Pass: missing pairs, order, vocabulary, payload, timing and tone.

### Artifact and observation contracts

The only production caller is `server.py`. It imports the loader from
`orchestration.turns.queue_cap` and still passes `int(cfg["turn_queue_cap"])` to
`App.install_registry`. The old module is absent. Substrate's `describe_error` and
`substrate_home` public exports are the same objects formerly used through the
boundary namespace.

Compared with `02650ecf`, the loader body matches byte for byte after replacing
`api.substrate_home` and `api.describe_error` with the direct public imports. The
three config test bodies match after removing the `lifecycle.` qualification.
The retained HTTP test file matches after removing the old import and the moved
tests. Both new files meet the line and column limits. The existing `cfg` names
moved with the config tests. The per-card naming entry transfers two counts
from the HTTP spec (14 to 12) to the config spec (0 to 2).

All six observations passed in the scratch test environment.

- A valid `[session]` config reads cap 7.
- A missing file returns cap 4.
- Malformed TOML returns cap 4 and prints `TOMLDecodeError` and `using defaults`.
- Three concurrent turns receive HTTP 200 and the fourth receives exactly the
  existing HTTP 429 response body, including cap and queue position 3.
- The HTTP 429 response meets the existing 0.3-second assertion.
- Four sequential callers receive HTTP 200 with cap 3.

### Signal trace and Rubber Duck Pass

The focused suite's server JSONL was captured before fixture teardown and
checked against vocabulary 0.87. Session IDs are represented below by their test
session names. No config load emits a trace signal.

| Process sequence | Signal | Vocabulary narration |
| --- | --- | --- |
| 0 | `SESSION_CREATED` | The server created session capped with driver deterministic, workspace shape flat and continued-from none. |
| 1 | `API_REFUSED` | The server answered a turn request with HTTP 429 from `session_turn:118`. |
| 2 | `TURN_ACCEPTED` | The server accepted capped turn 0 with zero attachments and zero by reference. |
| 3 | `TURN_ACCEPTED` | The server accepted capped turn 1 with zero attachments and zero by reference. |
| 4 | `TURN_ACCEPTED` | The server accepted capped turn 2 with zero attachments and zero by reference. |
| 5 | `SESSION_CREATED` | The server created session immediate with driver deterministic, workspace shape flat and continued-from none. |
| 6 | `API_REFUSED` | The server answered a turn request with HTTP 429 from `session_turn:118`. |
| 7 | `TURN_ACCEPTED` | The server accepted immediate turn 0 with zero attachments and zero by reference. |
| 8 | `TURN_ACCEPTED` | The server accepted immediate turn 1 with zero attachments and zero by reference. |
| 9 | `TURN_ACCEPTED` | The server accepted immediate turn 2 with zero attachments and zero by reference. |
| 10 | `SESSION_CREATED` | The server created session freeing with driver deterministic, workspace shape flat and continued-from none. |
| 11 | `TURN_ACCEPTED` | The server accepted freeing turn 0 with zero attachments and zero by reference. |
| 12 | `TURN_ACCEPTED` | The server accepted freeing turn 1 with zero attachments and zero by reference. |
| 13 | `TURN_ACCEPTED` | The server accepted freeing turn 2 with zero attachments and zero by reference. |
| 14 | `TURN_ACCEPTED` | The server accepted freeing turn 3 with zero attachments and zero by reference. |

- **Missing pair.** The HTTP-only harness has no window presentation step.
- **Order violation.** Session creation precedes accepted turns. The refused
  responses precede the accepted-turn signals while the admitted turns wait in
  the test's delayed dispatcher.
- **Vocabulary gap.** All 15 rows use existing tags.
- **Payload anomaly.** All required fields match. The turn indices run from
  zero through the last accepted turn in each session.
- **Timing surprise.** The two over-cap cases refused while the admitted calls
  were delayed. The dedicated immediate-refusal assertion passed.
- **Tone trace.** The refusal body retains `session queue full`. The malformed
  config diagnostic retains `using defaults`.

Two scratch trace checks initially assumed one-based counters and exited 1.
The first assumption was about process sequence and the second about turn
indices. The corrected zero-based check exited 0 for all 15 rows. The checks
required no edits to the tests or runtime. The pass found no runtime anomaly.

### Verification and branch

Implementation commit `278881a8` on `card/queue-cap-owner` passed the normal
commit hooks, including import layers, names, dead code and secret detection.
Prettier and ShellCheck had no matching files. The initial branch push exited 0.

| Command | Exit | Output |
| --- | --- | --- |
| `TRACE_PRINT=1 PYTEST_ADDOPTS='-m "not realmodel"' uv run --project ../substrate python -m pytest -q -s tests/orchestration/turns/test_queue_cap.py tests/test_server_session_queue_cap.py` | 0 | 6 passed in 4.70s. Trace totals were 3 sessions, 10 accepted turns and 2 refusals. |
| `uv run --project ../substrate lint-imports` | 0 | 876 files and 5,998 dependencies analyzed. 6 contracts kept, 0 broken. |
| `git diff --check 02650ecf` | 0 | No whitespace findings. |
| `uv run --project ../substrate ruff check --force-exclude orchestration/turns/queue_cap.py server.py tests/orchestration/turns/test_queue_cap.py tests/test_server_session_queue_cap.py` | 0 | All checks passed. |
| `uv run --project ../substrate ruff format --check --force-exclude orchestration/turns/queue_cap.py server.py tests/orchestration/turns/test_queue_cap.py tests/test_server_session_queue_cap.py` | 0 | 4 files already formatted. |
| `git grep -n load_daemon_config -- daemon` | 1 | Empty output, as required for no matches. |
| `PYTEST_ADDOPTS='-m "not realmodel"' npx tsx scripts/smallest_test_set.ts --base 02650ecf --run` | 0 | 105 Python specs, 0 TypeScript specs, 0 separate gates. 554 passed, 5 skipped in 319.23s. |
| `git commit -m "Move the turn queue cap loader into orchestration"` | 0 | All applicable normal hooks passed. |
| `git push -u origin card/queue-cap-owner` | 0 | Created the remote branch and set the upstream. |

The five skips all came from
`tests/orchestration/drivers/test_harness_driver_profiles.py` and require
`SUBSTRATE_LIVE_DRIVER_TESTS=1`. Pytest reported one real Codex turn at line 156,
three real driver turns at line 171 and one real Claude turn and commit at line
211.

An inline `uv run --project ../substrate python` check compared the source and
tests to Git blobs from the base. It exited 0. The loader is 31 lines with a
maximum of 92 columns. The moved test file is 28 lines with a maximum of 80
columns. The corrected capture used the same focused pytest arguments in an
inline pytest runner and ended with `Trace check passed for 15 rows.`

The initial caller search surfaced incidental Markdown references in excluded
working-agreement and planning paths. The caller review used the source-only
search and the call sites it found.

Card status remains pending for supervisor review.

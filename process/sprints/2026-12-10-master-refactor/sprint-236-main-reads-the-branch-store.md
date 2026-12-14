---
id: 236
card: master store-1
status: closed
phase: 6
pass_kind: functional
---

# Sprint 236 — main reads a store after the branch writes it

## scope

Add a repeatable shared-store compatibility scene to harness/observation/observe.py.
On one fabricated store, run main, then modular-refactor, then main again, each with
its own matching substrate checkout. Main creates deterministic sessions; the branch
takes a turn in an ended session (two runs on its existing record), starts an application
run and a delegate child; main then lists every session and reads the two-run record
through its last event. Compare the branch's and main's final reads of the same data.
This is master plan section 11's synthetic prerequisite, not the later real-store proof.
Run it again after DM25 in stage 7.

## prerequisites

Sprints 228, 234 and 235 closed. No other Stage 6 implementation starts before this proof.

## context_files

Read the kit AGENTS.md, this card, and the code needed below. The user's explicit
builder-reading rule supersedes the kit's broader startup reading: do not read the
BLACKBOARD, full working agreement, full kit or planning archive.
- harness/observation/observe.py, scene.py, scene_list.py, scene_report.py, stable_names.py
- harness/observation/scenes_session.py, scenes_runs.py, scenes_work.py
- tests/_quit_daemon.py, _quit_stand_in_driver.py, test_observation_tool.py
- Relevant session, record, application and child routes in the two checkouts as needed.

## signal contract

### Emits

No new product tag or vocabulary change. Capture existing daemon traces for each
launch separately, along with API answers and record events. Failures are evidence,
not values to normalize away.

### Consumes

SESSION_CREATED, TURN_ACCEPTED, and run lifecycle evidence where the corresponding
version emits them. Confirm store scan completion before calls on versions that emit
STORE_SCANNED. Verify actual records and responses, not trace presence alone.

### Invariants

No real state folder, signed-in driver, remote model or installed app is used.
One daemon at a time owns the fabricated store; each is stopped before the next starts.
Each launched version imports its own substrate library; verify and report those paths.

## artifact contract

### Files created/modified

Allowed: harness/observation/observe.py and focused new shared-store modules in that
directory; tests/test_observation_tool.py and/or tests/test_store_compatibility.py (new);
tests/_quit_daemon.py only if shared launch support needs correction. Update this card
with the builder report, leaving closure to the supervisor. Product changes are outside
this card: report an actual compatibility failure with evidence before proposing a fix.
The supervisor owns working-agreement registry entries and integration records.

### Content assertions

- The entry is reachable through observe.py --compare MAIN_UI BRANCH_UI with a
  specifically selected shared-store scene; document its exact command in the report.
- Unlike ordinary two-checkout observations, this scene passes one physical store
  sequentially through main -> branch -> main. Do not copy separate fresh stores and
  call their equality compatibility.
- Main creates at least two sessions using deterministic drivers, including one ended
  session. The branch resumes that ended session on the same record, verifies two
  RunStarted events and their linkage, and produces a run and a child using deterministic
  or local scripted stand-ins only.
- Before the final main launch, capture the expected session identities and complete
  record event sequence using the branch. Main must list every expected session and
  return the record through its final event, including the second run's distinctive text.
  Count/content assertions must detect a reader silently stopping at the first run.
- End/settle work before handoff. Main's reading must not destroy or truncate records.
- Prove a planted incompatibility in scratch data or a scratch code copy is detected:
  the real command exits 1 and names what main could not read. Never plant in the
  integration worktree or edit a checksummed record without preserving valid framing
  when testing a semantic incompatibility.
- Existing observation modes retain their behavior. A failed scene cannot compare equal
  merely because both sides failed.
- Source files remain below 500 lines at 100 columns; full-word names; one descriptive
  module header only, no function docstrings or explanatory inline comments. Tool
  directives and command help docstrings are allowed. Baselines never grow.

### Command exit codes

Minimal checks only:
1. Focused tests of shared-store orchestration, its assertions, and the planted failure: 0.
2. tests/test_observation_tool.py (existing affected tool tests): 0, once after implementation.
3. The new scene on the actual pinned main and branch pairs: 0; planted variant: 1.
4. Changed-file lint/type/format checks required by the commit hooks: 0.
No full Python suite, Electron gates, all-scenes run, packaging or whole-stage checks.

## observation contract

Use scratch HOME, SUBSTRATE_HOME, socket and trace paths for every child process.
Keep workspaces inside the scratch root. Clear inherited SUBSTRATE_* and Python import
overrides that could select another version. Use a matching environment or explicit
verified import path per checkout, never silently reuse the branch library for main.
Keep per-launch logs and observation results outside git. Record the four checkout
commit hashes, module paths, returned session identities, both run boundaries, final
event/text and the planted failure's diagnostic. Clean up only processes and temporary
folders created by this card. No original store is read or copied.

## done criteria

The positive and planted-negative commands prove compatibility and failure detection
on the actual two repository pairs, with minimal tests passing. Any real incompatibility
is reported as a blocker, not hidden by normalization, changed fixtures or a weakened gate.

## notes

The current observation tool launches separate stores and its helper appends daemon.out;
when reusing a root, do not accept an old port readback as the newly started daemon's port.
The existing child scene uses a local scripted claude stand-in. It must never reach a real
claude executable. The ordinary scene remains independent of this shared-store lifecycle.

## self-review checklist

- [x] One concept: compatibility of one store across two program versions.
- [x] Contracts include positive evidence and a planted failure.
- [x] No new vocabulary and no product changes.
- [x] Minimal tests; full verification deferred to the stage integrator.
- [x] More than two files may be needed for the single scene and its command/test callers;
  the supervisor records the exception.
- [x] The real-store release proof remains separate and outstanding.

## where to work

Builder worktree:
`/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-store-1`
Branch: card/store-1, based on substrate-ui 8e00fa3b.
Integration UI: ../substrate-ui; branch library: ../substrate at 1479ab11.
Main checkouts are at the workspace root's substrate-ui and substrate; inspect their
commit hashes and use detached scratch worktrees if isolation is needed. Do not edit
those checkouts or change shared Python installations. Only scratch environments may
be installed or adjusted. A node_modules symlink may point at ../substrate-ui/node_modules.

Push each commit, as the project's standing instruction requires. Never merge, use
--no-verify, reset another checkout or stash shared changes. Stage files by explicit names.
Commit messages state the change without attribution.

## signal report

Return commit hashes, exact commands and exit codes, test counts, observation evidence,
the Rubber Duck Pass (missing pairs, ordering, vocabulary, payload, timing, tone), and
any unmet assertion. Do not mark this card closed; the supervisor independently grades it.

## builder report — 2026-12-13

Implemented the synthetic sequential store handoff. Status remains pending for supervisor
review; no product fixes or merges were made. The two new modules own the shared-store
scene and the isolated checkout launcher respectively. The supervisor owns their canonical
registry rows. No baseline grew and no new dependency or signal was introduced.

### Files created

- `harness/observation/shared_store.py`
- `harness/observation/shared_store_launch.py`
- `tests/test_store_compatibility.py`
- `process/sprints/2026-12-10-master-refactor/sprint-236-main-reads-the-branch-store.md`

### Files modified

- `harness/observation/observe.py`
- `tests/_quit_daemon.py`

### Commands and results

All commands below run from the builder worktree unless noted.

- `../substrate/.venv/bin/python -m pytest tests/test_store_compatibility.py tests/test_observation_tool.py -q`
  — exit 0, **36 passed in 13.44s** (13 focused checks and 23 existing tool checks).
  Earlier sandbox attempts returned exit 1, 29 passed / 7 failed because daemon socket
  binding raised `PermissionError: [Errno 1] Operation not permitted`; the approved
  execution with socket access passed. No assertions were weakened.
- `../substrate/.venv/bin/python harness/observation/observe.py --compare ../../../substrate-ui . --scene shared_store --out /private/tmp/store-236-supervisor-positive`
  — supervisor independently observed exit 0: `main read every session and the full two-run record`.
- `../substrate/.venv/bin/python harness/observation/observe.py --compare ../../../substrate-ui /private/tmp/compat.rjke9V/branch-write/substrate-ui --scene shared_store --out /private/tmp/compat.rjke9V/branch-write-negative`
  — supervisor independently observed exit 1:
  `main_read: AssertionError: main read 41 of 70 events for s_04d749a5196e4fbeb5925423; expected through substrate.RunFinalised at seq 69`.
- `../substrate/.venv/bin/ruff check harness/observation/observe.py harness/observation/shared_store.py harness/observation/shared_store_launch.py tests/_quit_daemon.py tests/test_store_compatibility.py`
  — exit 0, `All checks passed!`.
- `../substrate/.venv/bin/ruff format --check harness/observation/observe.py harness/observation/shared_store.py harness/observation/shared_store_launch.py tests/_quit_daemon.py tests/test_store_compatibility.py`
  — exit 0, `5 files already formatted`.
- `git diff --check` — exit 0, no output.
- `../substrate/.venv/bin/python scripts/check_file_size.py` — exit 0,
  `20 files over 500 held in the baseline`.
- `../substrate/.venv/bin/python scripts/check_names.py` — exit 0,
  `2800 findings in 735 files held`.
- `../substrate/.venv/bin/python scripts/check_private_imports.py` — exit 0,
  `56 findings in 35 files held`.
- `../substrate/.venv/bin/python ../substrate/scripts/strip_comments.py --check`
  — exit 0, no output.

### Observation evidence

The positive recording is `/private/tmp/store-236-supervisor-positive/shared_store.json`.
Every launch records source identities, API answers, raw daemon log, trace and exit 0.
Actual sources:

- Main UI `0d7962b00b8b80cc319f68f0dd22af5aa1ac8ec0`, substrate
  `7bc985ca675abb1e247fcfcd3ded06195641f48d`, imported from
  `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/substrate/src/substrate/__init__.py`.
- Branch UI `8e00fa3b1de3d4dd4f4f46f8058dd878cf71d487`, substrate
  `1479ab11d1e2e592dc5b6b844c77aaaac0ac5548`, imported from
  `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/src/substrate/__init__.py`.

Main's final listing returns all four expected identities and unchanged record paths:
`s_b1f9caa6f8484172bd2d1916` (resumed), `s_c6915bb63b42418a85036f21` (other),
`s_4b5b6c8f8ccf4d4daf886997` (parent), `s_53805106922948beb6c5c0a2` (child).
They all have ended status. Main reads all 70 events with byte-equivalent JSON values
from the resumed record. Run `01M9S4GSZVW0XK9RWPCTD33VJR` starts at seq 0 and ends
at seq 40; run `01M9S4GTX78S1XZRYMTHZHMW3Y` starts at seq 41, names the first run as
`previous_run_id`, and ends at seq 69 with `substrate.RunFinalised`. Both distinctive
UserMessage texts are present: `first run written by main` and
`second run written by modular-refactor`. The awaited application run
`s_topo_1fa95a4927d54656b850` finalised. All 20 session/run file hashes are identical
before and after main's final reading.

Each launch gets a distinct scratch process directory and one common scratch state
root, so an earlier daemon port cannot be mistaken for a new launch. Only one daemon
owns the store at a time. The launcher uses isolated Python imports, an explicit sibling
substrate source path, scratch HOME/socket/trace/workspaces and a minimal PATH with the
local scripted claude stand-in verified before launch. Model inputs are deterministic.

### Planted branch-write incompatibility

The scratch checkout `/private/tmp/compat.rjke9V/branch-write/substrate-ui` is a
`git archive 8e00fa3b` export, beside a symlink to the matching branch substrate.
Its server has this added after `main()` returns, so it changes the fabricated store
at branch shutdown after the branch captured its expected 70-event record:

```python
    import json

    for segment in api.substrate_home().glob("sessions/*/record/*.open.jsonl"):
        lines = segment.read_bytes().splitlines(keepends=True)
        endings = [index for index, line in enumerate(lines)
                   if json.loads(line)["kind"] == "substrate.RunFinalised"]
        if len(endings) == 2:
            segment.write_bytes(b"".join(lines[:endings[0] + 1]))
            print(f"planted branch write: {segment}: kept first run only", flush=True)
```

This preserves every retained line and checksum; the complete second run is removed.
Main's reader is unmodified. The actual CLI fails with the named 41-of-70 diagnostic
above. The scratch export has no `.git`, so its recorded UI commit is null; its base
and exact added code are documented here. No integration or original checkout/store
was modified. The earlier preserved reader-only plant at
`/private/tmp/compat.rjke9V/negative/shared_store.json` also records 41-of-70, but that
recording alone does not establish its shell exit code and is supplemental evidence.

### Signal trace and Rubber Duck Pass

The recording retains complete traces; the contract sequence is:

1. Main emits STORE_SCANNED with zero sessions and zero skipped manifests.
2. Main emits SESSION_CREATED for both deterministic sessions, then TURN_ACCEPTED
   for each session at turn_index 0. Their records end with RunFinalised.
3. Branch emits STORE_SCANNED with two ended sessions and zero skipped manifests.
4. Branch emits TURN_ACCEPTED for the resumed session at turn_index 1.
5. Branch emits APPLICATION_RUN_STARTED and APPLICATION_RUN_FINISHED for the same
   awaited run, with finalised status.
6. Branch emits SESSION_CREATED for the parent, TURN_ACCEPTED for its first turn,
   then SESSION_CREATED for the child. The local stand-in executed and all sessions ended.
7. Main emits STORE_SCANNED with four ended sessions and zero skipped manifests;
   its responses return those sessions and the complete two-run record.

Missing pairs: none among required creation/turn/application evidence. Ordering: each
scan preceded scene calls; required trace events were checked in order and resumed run
linkage was verified. Vocabulary: no new tags. Payload: session identities, records,
sequence numbers, two run identities and distinctive text match. Timing: no observation
failure with socket access; sandbox binding failures are environment evidence above.
Tone: no product copy changes. The planted missing second run was detected as intended;
no genuine main/branch incompatibility was observed. This is the synthetic prerequisite;
the later real-store proof and rerun after DM25 remain outside this card.

## close

Closed 2026-12-13. Supervisor read every changed source and the positive recording,
independently ran the 13 assertion tests, the actual shared-store comparison (exit 0)
and the scratch branch-write incompatibility (exit 1, main read 41 of 70 events).
The builder ran all 36 focused tests. Normal hooks passed on commit 06c4865f and merge
0a5610a0. Both are pushed. GitHub CI on 0a5610a0 passed all four jobs:
https://github.com/laffeyp/substrate-ui/actions/runs/49195941681 .
The builder report above contains the observation evidence and Rubber Duck Pass.
The real-store release proof and repeat after DM25 remain outstanding as planned.

## verification supplement

Supervisor ran `npx tsx scripts/smallest_test_set.ts --base 8e00fa3b --run` in the
original card worktree after finding the omitted plan section 9 command. Exit 0:
55 selected tests passed in 15.87 seconds. Log: /private/tmp/card-store-1-selected-tests.log .
The earlier positive/negative runtime observations and CI result remain valid.

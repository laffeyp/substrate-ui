# Sprint 549 — raise the tool step budget to 200

```yaml
---
id: 549
status: closed
status_note: 2026-11-29. turn_max_steps default 24 → 200 in ../substrate/src/substrate/topologies/session/config.py; server.py's explicit turn_max_steps=24 → 200. Graded by supervisor re-run: kernel ruff check + format clean, mypy strict clean (166 files), golden master 19 passed, failure-modes + vocabulary tests 13 passed; substrate-ui ruff + mypy on server.py clean, the three tests that pin an explicit cap (test_quit_clocks_519, test_end_interrupts_running_turn_107, test_shutdown_interrupts_running_turn_101) 7 passed, full substrate-ui pytest 445 passed / 5 skipped. The first full kernel suite run failed 4, none caused by the change (proven by a stash-and-rerun on clean HEAD): test_realmodel_session_compaction's _Observed double predated the vision-tools images kwarg on _achat (fixed: the double takes and forwards images); test_mcp_frame_stream_is_pinned's fixture predated the vision-tools tool suite and the read_file cap text (regenerated, diff read: only the two new tool names, the cap text, per-run noise); test_bash_env_strip_513's two tests false-positived on a substring match — another variable's value carried "SUBSTRATE_HOME=" (npm_lifecycle_script, from inside a Substrate session) — and their fixture set relative launch-var values that wrote debris into the repo cwd (fixed: per-line startswith assertion, absolute tmp_path values); test_realmodel_background_bash_103 was a real-model flake, passed on re-run. Final full kernel suite: 1992 passed, 14 skipped, 0 failed.
phase: record-read-stalls
pass_kind: functional
depends_on: []
plan: process/planning/2026-11-29-record-read-stalls/RESEARCH-2026-11-29-tool-step-budget.md
---
```

## scope

Research r3 (`RESEARCH-2026-11-29-tool-step-budget.md`) measured the prototype-era step cap cutting off real work: 12 of the installed session's 38 turns (32%) ended at `turn_max_steps=24`, forced to answer "with what you have". This sprint takes the doc's option 2, the minimal real fix: raise the cap to 200 (matching `max_turns`), so the stoppage ends and the cap survives as a distant backstop against an unattended runaway loop. The no-progress guard (option 4) is the follow-up sprint; when it lands, the step count can be deleted outright.

## scope — exact changes

Two lines, one comment block each:

1. `../substrate/src/substrate/topologies/session/config.py` — `SessionConfig.turn_max_steps: int = 24` → `200`, with a comment naming the research and the reason.
2. `server.py` (the `session_topology` build at line ~1001) — `turn_max_steps=24` → `200`, with the same comment.

No other file. `ci.py` keeps its explicit `turn_max_steps=8` (the bundled CI records are golden-mastered on it); every test that pins a cap passes its own explicitly and is unaffected.

## prerequisites

None. Research r3 is written and committed.

## context_files

- `process/planning/2026-11-29-record-read-stalls/RESEARCH-2026-11-29-tool-step-budget.md` (the findings and the option verdicts)
- `../substrate/src/substrate/topologies/session/config.py` (the field)
- `server.py` around line 1001 (the daemon's explicit pass)

## signal contract

### Emits

No new tags. No record change: `turn_max_steps` appears on no envelope; the wrap-up directive and `stop_reason: "wrap_up"` are unchanged vocabulary, now practically unreachable at 200 steps.

### Invariants

Unchanged. A turn that somehow reaches step 200 still wraps up through `model-wrap-up-on-tool-result` exactly as before.

## artifact contract

### Files modified

- `../substrate/src/substrate/topologies/session/config.py`
- `server.py`

### Content assertions

- `SessionConfig.turn_max_steps` defaults to 200.
- `server.py`'s session build passes `turn_max_steps=200`.
- Each site carries a comment naming sprint 549 and research r3.

### Command exit codes

- `cd ../substrate && uv run ruff check src/substrate/topologies/session/config.py` → 0; `uv run ruff format --check` same file → 0.
- `cd ../substrate && uv run mypy` → 0 (strict, 166 files).
- `cd ../substrate && uv run python -m pytest tests/ -q -p no:cacheprovider` → 0 (full suite; golden master 19 included).
- `uv run --project ../substrate ruff check server.py` → 0; `ruff format --check server.py` → 0; `mypy server.py` → 0.
- `uv run --project ../substrate python -m pytest tests/test_quit_clocks_519.py tests/test_end_interrupts_running_turn_107.py tests/test_shutdown_interrupts_running_turn_101.py -q` → 0 (the explicit-cap tests).

## observation contract

The measurement that named the defect is the observation that closes it: with the cap at 200, no turn in either research record would hit it (the longest natural turn was 25 steps), and the wrap-up path becomes the backstop it was meant to be. The full kernel suite and the golden master prove no behavior shifted for every pinned configuration.

## done criteria

Both sites read 200 with their comments; every command above exits 0; the kernel tree and substrate-ui tree committed and pushed.

## notes

The number 200 is `max_turns`'s own value — one session, at most 200 turns, each turn at most 200 steps. The cap's unit defect (it counts steps, not progress) is unchanged and named in the research; the follow-up sprint replaces the count with a no-progress guard, at which point this field can be deleted.

## self-review checklist

- [x] Both sites changed, nowhere else.
- [x] Golden master byte-identical (19 passed) — no bundled record shifts.
- [x] Every explicit-cap test still passes — the plumbing honors a caller's cap.
- [x] Full kernel suite green.

# REVIEW — substrate's tests, parts 1 and 2, against the code

*2026-12-10. Adversarial review of `PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (P1) and `-part-2.md` (P2) against the master plan (M) and the code in `worktrees/modular-refactor/substrate/`.*

## Verdict

**Not ready to execute.** The line evidence in both parts mostly holds: 24 of 26 checked claims match the code. The placement does not. Both parts send `code_review` and `coding_flow` tests to `examples/`, which contradicts ruling 1 (M §6.1), and neither part says so. Both parts also send the `daily` tests to `examples/`, which contradicts ruling 2. Five of the "contradictions" the parts raise were already settled by rulings 2, 8 and 11; the parts argue against a version of section 6 that no longer exists. The two parts disagree on card names, a function name and the CLI test folder, and neither uses the card IDs the master's stage table schedules (T1–T19). That makes the stage order impossible to run as written.

## Findings

**1. `code_review` and `coding_flow` are patterns, but their tests go to `examples/`. CONFIRMED.**
- *Plan.* P1:128 sends `test_join_rest_of_fanin_450.py:59-67` to `examples/tests/code_review/` ("`code_review` and `code_evolution` are examples"). P2:158-162 send `test_code_review_declared_379.py:1-61`, `test_code_review_topology.py`, `test_coding_flow.py`, `test_coding_flow_declared_382.py` and `test_coding_gate_kills_its_group.py` to `substrate/examples/tests/`. P2:172 sends the coding-flow half of `test_on_failure_rest_456.py` there too. P1:73 and P2 D9 (P2:281) both call `coding_flow` "the example".
- *Evidence.* M:63 (ruling 1) puts `code_review` whole and `coding_flow` with its gate and task in `substrate/agents/patterns/`. The P1 target table (P1:45) and the P2 target table (P2:24) list only `best_of_n` under `agents/patterns/`.
- *Wrong.* The tests are placed by where the code sits today. Check 2 (P2:234) would then let `examples/tests` import a pattern while the pattern has no tests of its own. Neither section 5 of P1 nor section 6 of P2 records this departure from the ruling.

**2. `daily` is an application, but its tests go to `examples/`. CONFIRMED.**
- *Plan.* P2:154 sends "the `daily` case → `substrate/examples/tests/test_daily.py`". P2 C2 (P2:312) says ruling 2 "lists … four" applications and keeps `daily` a demo. P1:156 calls the `daily` record "the example `daily` record". P1:178 counts `daily` among the "eleven" example golden records.
- *Evidence.* M:64 names "all five manifests", including "`daily`, which opens a standing session". `record/test_golden_master_18_360.py:35-56` lists `daily` and `code_review`. By rulings 1 and 2, then, the example share of the 18 records is nine, not eleven.
- *Wrong.* C2 misquotes the ruling.

**3. Five contradictions argue against rulings that already settle them. CONFIRMED (against M §6).**
- *Score verb.* P1:113 and P1:338 say "Ruling 8 does not name `score`". M:70 says "`score` … goes to the research".
- *Example routes.* P2 C1 (P2:311) says ruling 8 "keeps `run`, `replay` and `topology`". M:70 removes `--topology NAME`, `topology list` and `demo`, and names topologies by `--topology-module`.
- *`list_topologies`.* P2 C3 (P2:313) is answered at M:64: "The `list_topologies` tool lists the program's applications."
- *Python home.* P2 C5 (P2:315) is answered at M:70, which sends `cli/interpreter.py` to substrate-ui.
- *Private fault seams.* P1 X6 (P1:313) and P1 §5.1 (P1:336), and P2:316, ask for a ruling that M:73 (ruling 11) already gives: a public fault seam in `substrate.testing` and one in orchestration's test support.
- *Consequence.* Cards built on the stale reading are wrong. P2:28 and P2:155 create `substrate/tests/cli/test_unknown_topology.py` for `run --topology nonesuch` (`topologies/test_bundled_topologies.py:25`), a flag ruling 8 deletes. P2:155 and P2:180 build `test_examples_through_the_command_line.py` around `topology list` and `demo replay`, which no longer exist.

**4. The two parts use incompatible names for the frame pin and its cards. CONFIRMED.**
- *Plan.* P1 P3 (P1:286) renames `pin_or_regen` to `pin_frames` and calls the card P3. P2:103 and P2:252 expect `normalize, pin_or_regen` "after part 1's T4". P2:254 cites "part 1, T2" for the conftest; P1 calls that card P2.
- *Evidence.* `tests/_characterization_361.py:81` defines `pin_or_regen`.
- *Wrong.* One of the two parts calls a function that will not exist after the other part's card lands.

**5. The master's stage table cannot be mapped to either part. CONFIRMED.**
- *Evidence.* M:155 schedules "substrate's tests T1, T2, T4–T6, T8, T11, T13, T14" in stage 2, and M:158 schedules T19 in stage 5. P1 uses P1–P4, R1–R8, X1–X6 and M1–M6. P2 uses F1–F2, D1–D12, R1–R7 and M1–M2.
- *Wrong.* Both parts use R1 and M1 for different cards. Neither part gives a T-to-card table. No reader can tell which cards are stage 2, and the wave script in M §10 has no IDs to read.

**6. The two parts give the CLI test folder different names. CONFIRMED.**
- *Plan.* P1:23 rules that "`cli` is not a full word" and sends substrate's CLI tests to `command_line/`. P2:28 and P2:155 target `substrate/tests/cli/`.
- *Wrong.* P2 also keeps abbreviations its partner part bans: `test_cli_context_tokens.py` (P2:72), `test_cli_and_ollama_responders.py` (P2:177), `test_session_ci_record.py` and `test_application_ci_runs.py` (P2:96, 154), and `test_session_topology_e2e.py` (P2:97). P1:203 rejects `ci`, and P1:92 rejects `e2e`. The name check in P2 §3.7 greps only for numeric suffixes and `realmodel`, so it passes all of these.

**7. `real_model/` is placed by the test harness, against P2's own rule. CONFIRMED (plan text).**
- *Plan.* P2:12 says "A test is placed by its subject, not by its harness." P2:48 nevertheless groups 13 files by the fact that they hit a live model, across delegation, compaction, background tasks and context lookup.
- *Wrong.* The pytest marker `realmodel` (`pyproject.toml:107`) already selects these tests, so the folder duplicates that marker and hides no decision. P1 does the opposite: P1:205 and P1:232 keep real-model tests with their subject in `prompts/`. The two parts disagree.

**8. Shallow or job-cut target modules. CONFIRMED (plan text) and INFERRED (design).**
- *Shallow.* P2:31 `tests/support/__init__.py` states "none; package marker" as its decision; principle 3 (M:17) merges such a module into its caller. P2:35 `support/text.py`, a 24-line word list, is shallow.
- *Cut by job.* P2:20 `substrate/agents/testing.py` names three decisions: a scripted responder, decoding a positional list, and where the schema fixture lives. Its noun, "test doubles", is a job. P1:36 puts `robustness_topologies.py` in `kernel/` while the parallel shared topologies go to `support/` (P1:33-34), with no reason given.

**9. P2's check 3 misses bare imports of test modules. CONFIRMED.**
- *Evidence.* P2:237 greps for `from tests\.…test_`. P1:261 says the bare form (`session/test_handoff_control_334.py:22`, `from test_changes_reach_next_prompt_300 import`) is what the draft's check missed. P2 repeats that miss across 157 files.

**10. Stage 2 moves files into `substrate/tests/agents/` and `substrate/testing.py` before their homes exist. CONFIRMED.**
- *Evidence.* `src/substrate/agents/` does not exist. P2 F1 (P2:261) creates `substrate/agents/testing.py` as the first card, with no stage given. P1 P3 extends `substrate/testing.py`, which the building-blocks plan owns (P1:32). The public API it must sit on arrives in stage 3 (M:156).
- *Wrong.* Neither part says which stage F1 and P3 run in.

**11. X5 lands a failing kernel test ahead of a stage-3 fix with no xfail plan. INFERRED.**
- *Evidence.* P1:312 writes `kernel/test_run_finalised_is_terminal.py` first. The fix is B8/B9 in stage 3 (M:156). The pinned test `kernel/test_append_at_rest_k340.py:122-131` is confirmed.
- *Wrong.* Between those stages, the CI and commit-hook contracts (M §7) fail on every card unless the test is marked xfail, and the card does not say so.

**12. Small count errors. CONFIRMED.**
- P2:265 says the session package has 32 modules; `ls src/substrate/session/*.py` shows 31.
- P1:331 says `session_build` has 34 importers in part 1; grep finds 36 files across those folders.

## Claims verified as stated (CONFIRMED)

- Line counts: `test_assay_report.py` 701, `test_robustness.py` 608, `test_tool_args_rest_of_suite_433.py` 853, `test_tool_loop_topology.py` 700, `test_session_topology_failure_modes.py` 466.
- `test_trigger_names_264.py:30` points at a folder that does not exist (D1).
- `test_session_topology_bundled.py:111` is a bare `assert_sequence`.
- `test_session_prompt_vocabulary_v02.py:91-92` compares each name with itself.
- `test_best_of_n.py:21` imports `Candidate`, `Verdict` from `coding_flow`; `test_best_of_n_verified_failure_455.py:18` shows `best_of_n` exports them.
- `test_bundled_app_factories_224b.py:59` accepts `MaxRoundsExhausted`.
- `test_handoff_control_334.py:22` has the bare test-module import.
- `test_harness_events.py:74` reads `sys.modules`.
- `test_model_thinking.py:68` writes to `/tmp/session-test`.
- `test_unsupported_frame_version_460.py:69` asserts a value is itself.
- `test_cli_responder_cancel_102.py`, `test_producer_timeout_error.py` and `test_read_last_envelope_310.py` lack SPDX headers.
- `scripted_respond_to.py` and `manifest_field.py` have no importers; `monkeypatch_sessions_base` is only exported (`_sandbox.py:82`).
- `test_bundled_topologies.py:25` passes `/tmp/x_nonesuch`; `test_walking_tools_bounded_107.py:22` walks from `/`; `test_realmodel_tool_exec.py:149-156` has a `pass` body.
- `session_build` has 74 importers.
- `test_joins_449.py:17-19` imports `coding_flow.Verdict` and a test module.
- `test_delegate_session_child_333.py` uses `composite_of` at 48, 84, 179 and 283.
- The private patches X6 cites are at the stated lines.
- `test_append_at_rest_k340.py:122-131` pins that a finalised record refuses an append.
- `test_subscription_index_370.py:18` imports `_SubscriptionIndex`.
- `test_to_registration_464.py:25-27` asserts 18 bundled topologies.
- `cli/test_cli.py:5-9` claims F-API-6 enforcement.
- `frozen_model_calls` is imported by exactly the two part-1 files P1 names.

## Not read

The full text of the two SYNTHESIS files and the other layer plans (building-blocks, agent-library and orchestration rows) were not read. Findings 1–3 rest on M §6 alone. No mapping row's line ranges for splits were checked beyond the ones listed. The X1 `KeyError` and the line-count estimates for the targets were not run. `test_cli_signals_220.py` was read only at lines 87-103. Nothing under `substrate-ui/` code was read.

# REVIEW — the work through stage 4, against the plan and against the running code

*2026-12-12. Code reviewed: substrate `6e4fc722`, substrate-ui `bab9286d`, branch `modular-refactor`. Suites, builds and gates ran in clean clones, so they tested what is committed. Two later commits (substrate `8fa94f8f`, substrate-ui `92576f67`) rename one constant and close sprint 160.*

## Verdict

Stages 3 and 4 are built and sound, apart from two regressions that stage 4 introduced (findings 2 and 3). Stage 2 is not built: 61 of its 130 cards were not done or were done in part, no decision defers them, and the branch records "stage 2 end" (`ac4113c8`). The program's Ollama sessions now fail on the first 429 or 503.

## What passed

| Check | Result |
|---|---|
| substrate suite at `618afb2f` | 2,727 passed, 11 skipped, 1 expected failure (O-18) |
| substrate suite at `31f6f99c` | 2,705 passed; the other 22 failed against a substrate-ui one commit behind, and `tests/cli` passes (97) at matched tips |
| substrate `ruff`, format, `mypy`, 5 import contracts, package names, string loads | pass |
| substrate conformance | 15 passed, 1 deferred by the spec, 1 skipped (performance) |
| substrate-ui Python suite | 746 passed, 5 skipped; 1 failed only because the clone sits in a temp folder, and passes in place |
| substrate-ui `tsc`, lint, cycles, unit specs | pass; 372 specs |
| Coverage, breakdown, gate index, size, names, private imports | exit 0 |
| Electron build and golden master | pass; 3 records identical to their captures |
| 12 Electron gates | pass: `session_prompt_once_across_restart`, `graph_model_lane_on_resume`, `resume_after_two_ends`, `record_open_signals`, `delegate_pane`, `editor_save`, `run_panes`, `main_signals`, `trace_files`, `electron_security`, `window_host_isolation`, `stream_resume` |

Ruling 6 was also driven by hand. A resume and an at-rest append on a finalised record each start a run linked by `previous_run_id`; counts restart; a 118 KB manifest survives both. A record ended and resumed before this change takes its next turn as a new run.

## Findings

**1. Half of stage 2 was skipped, and nothing says so.** The breakdown's stage 1–3 cards were matched to the 171 sprint files, then to the code. 66 have no sprint and are absent or partial in the code: 3 in stage 1, 61 in stage 2, 2 in stage 3.

| Plan | Not built (`*` = a defect card) |
|---|---|
| Controller | 4, 5*, 6*, 7*, 8*, 9, 11, 12, 13, 14*, 22 |
| Electron main | M4–M9, M11, M12, M14, D1*, D3*, D4*, D5* |
| Window and editor | M1–M7 |
| Harness part 1 | T6, T20*, T25 |
| Harness 2a–2f | T2A-9*, T2A-12*, H2b-4, H2b-10*, H2b-11*, T2c.1, T2c.2, T2c.3, T2c.5*, T2c.6, T2c.8*, D1, D2, D6, D7, D10, D15*, E4, E5*, E6, E7*, F1, F3, F4 |
| substrate's tests | 1-M1, 1-R2, 1-R3, 1-R5, 1-R8, 1-X2*, 2-R5, 2-R7 (several in part) |

The code agrees: `web/surface`, `web/views`, `web/editor` and `web/window` do not exist; `App.tsx` is 1,382 lines, `electron/main/application.ts` 1,303, `window_load.ts` 1,551 with 67 importers. The breakdown builder cannot see this, because it checks that a need names an earlier card, not that the card was done. Stage 5 needs none of the 66. The first cards that do are H2b-8 (stage 6, needs H2b-4), hosts H-17 (stage 7, needs window M2) and controller 15, 16, 19 and 21 (stage 8).

These defects are live today:
- **Electron main D1.** Five IPC channels act without `senderWindow` (`application.ts:1138, 1146, 1269, 1276, 1292`): a sub-frame can write trace records, close a window or open a dialog.
- **Electron main D4.** `serverUp` is set true at `:1219` and never cleared, so a window opened during the backend-stopped dialog loads a dead port.
- **Electron main D3.** The checker still reads `server.jsonl` synchronously for each record (`trace.ts:113`).
- **Controller 6.** `/model` mid-session changes only the chip (`session_form.ts:25-37`); no request is sent.
- **Controller 5.** A re-attach leaves `saveWarnings` and `ackPending` set, and only `attachExisting` clears the delegate state (`attach.ts:280-281`).
- **Controller 7.** A refused attach leaves the pane bound to the old session with an empty transcript (`attach.ts:203-206`).
- **Controller 8.** A dropped pane's task, run and child timers have no `dispose`.

Fix: build them before stage 6, starting with D1, D4 and controller 5–8, and make the builder fail when a stage starts with an earlier card open.

**2. An Ollama turn now fails on the first 429 or 503 (regression, A12 with A15).** The connection raises `ProviderStatusError` at once, so that `RateLimitedResponder` is the only retry. Only the research builds one (`research/swebench/matrix.py:81`). The daemon gives sessions a bare `OllamaResponder` (`daemon/drivers/resolver.py:153`). Run against a server that answers once with the status and then with 200:

| First answer | Before (`7bc985ca`) | Now |
|---|---|---|
| 503 | reply on the second try | `ProviderStatusError`, one try |
| 429 | reply on the second try | `ProviderStatusError`, one try |
| 500 | reply on the second try | reply on the second try |

The plan caused this: A15 calls Ollama "the one adapter it wraps" and never asks who runs it unwrapped. The responder's docstring still promises that "a cloud-tier 503 must not crash a whole run" (`agents/ollama/responder.py:44`). Fix: the daemon's resolver wraps Ollama in `RateLimitedResponder` with one `SemaphorePool` for the process. The wrapper has only `respond`, so it must also carry the tool-calling and streaming methods sessions use.

**3. At the step budget, a failed run can be reported as a success (regression, A20).** The loop refuses a "done" answer after a `bash` that exited non-zero and marks it `[unverified — …]`. The new wrap-up step skips that check. Given a last `bash` with `exit: 1`, the same reply comes back marked in mid-loop and unmarked at the budget (`model_step.py`, the `final` branch). Before A20 the wrap-up returned the tool's own output, which showed the failure. Sessions keep their own wrap-up until stage 5 and then take this one. Fix: apply `_last_bash_nonzero` in the `final` branch, test first.

**4. `inspect_record` does not page when given only its cursor (A22 left it).** The tool tells the model to call again with `continue_from`. `format` then defaults to `summary`, so page two comes back as a summary with no events. The cursor does not carry `format` or `limit`, and the schema still requires `record`. A22's tests pass `format` by hand. Fix: put both in the cursor, and require `record` only without one.

**5. Stage 1's formatting commit never happened.** The plan puts Prettier and 100 columns "in one commit" in stage 1. Prettier is in no package file, hook or workflow. The TypeScript holds about 13,560 lines over 100 columns, suppressed in `eslint-suppressions.json`, and 331 Python files are exempt from E501. The window plan's line estimates rest on that commit.

**6. Baselines keep room for files that are gone.** 16 entries name deleted files: 3 in `file_size.json`, 11 in `names.json`, 2 in `private_imports.json`. A new `conformance/conformance.py` could be 699 lines and pass. `check_package_names.py` already fails a dead entry; these three checks should too.

**7. Two test cards of stage 3 are open.** `test_unsupported_frame_version_460.py:69` still asserts that a name is itself (1-X2), though the public API it waited for exists. `substrate_ui_boundary_names.py` is still the hand-copied contract that 2-R7 replaces.

**8. Comments in the new modules name modules that do not exist.** `agents/model_call.py` says its records live in `substrate.types` and the adapters in `substrate.reference`. `agents/command_line/responder.py` cites `harness_streams.StreamReply`, which is now in `stream_parsers.py`.

**9. A file read of non-Latin text passes the inline cap (older than the refactor, moved with A10).** `_capped_output` in `tool_runner.py` counts characters against a byte limit. A capped read of Chinese text came out at 137,881 bytes against the 65,536-byte blob threshold, which is the wedge its own docstring says it prevents.

## Stage 4's end

All 38 stage 4 cards are done or split with a recorded reason, except T27.4: the full suite and every gate, once. The Architect deferred stage 3's full run to this point, so it is the first full gate run since stage 1's was stopped part-way. CI on the two newest commits was still running at 09:46.

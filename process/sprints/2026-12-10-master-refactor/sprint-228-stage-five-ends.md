---
id: 228
card: test harness 1 T27.5
status: closed
phase: 5
pass_kind: functional
---

# Sprint 228 — stage 5 ends

## scope

Cards test harness 1 T27.5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

The stage's last card. Everything put off to "the end of the stage" is listed here, and each is run or answered.

Run once, on one commit of each repository:
- The observation script, `--compare`, between the program as it stood when stage 5 began (substrate-ui `94c048ea`, substrate `43ac6167`, each in a worktree of its own with its own environment) and as it stands now. Each difference is named in the close with the sprint that meant it; one that no sprint meant is a defect of this stage.
- The full tests of both repositories, and every check of the master plan's section 7.
- The Electron gate set, and the golden master.
- `npm run pack:dev`, then `packaged_app_smoke`. Then, in the packaged app with a temporary state folder, one session with a bundle, a role, a skill and a review run, a language view over the size that starts a child, and the trace sprint 200 owes.
- Owed with a real model: the tool tests of sprint 197, `handoff_live` (198), `tool_delegate_many` (214).
- The Rubber Duck Pass sprint 204 closed without: over the packaged session's trace, for the records list, a record's views, an attachment and the list of sessions by status. It goes in `sprint-204-CLOSEOUT-ADDENDUM.md`.
- Answered on 2026-12-13 and given their own sprints: `chat` loses its reply when piped input ends at once (232), and a damaged byte inside a record costs the lines after it, with nothing said (233).

Four things a review of 2026-12-13 found owing, each its own commit:
- The proof that behaviour did not change is kept in a scratch folder. One observation script goes into `harness/` with its scenes: a served daemon on a temporary state folder, stand-in drivers, and for each scene the answers, the trace's tags and the record's kinds, less ids and times, with a `--compare` of two checkouts. It is made from the scripts of sprints 222, 227 and 229, and proved by planting one difference. Stage 6 runs it before and after each card that touches a route. No recording goes into git.
- Done on 2026-12-13, before the card started: the entry for stages 1 to 5 in `KIT_DIARY.md`; the entry for sprints 199 to 233 in the log under hard rule 6; and the statements in `WORKING_AGREEMENT.md` and `README.md`, outside the registry, that were no longer true. The card reads them once more against its own results.

The full run also writes the two coverage files that GitHub reads on a pull request: run `diff-cover` once over each against `main` (the commands are in section 11 of the master plan, condition 6) and write both numbers in the close. They decide nothing here.

Then `python3 scripts/fold_entries.py`, the checks again with the same result, and `scripts/baselines/entries/` left empty.

A failure is fixed in the card that owns the code, as a commit of its own with its test, before this card closes.

`harness/run_gates.ts` stopped at the first gate that failed, so a run showed one fault at a time. It runs every gate since 2026-12-13 and lists every failure at the end, with the same exit code: proved with `SEARCH_STALL_PLANT=loop`, where `search_worker_stall` fails and `search_worker_pool` after it still runs. The gates were last run whole on 2026-12-12, before most of this stage, and GitHub runs none: faults in gates no sprint named are to be expected, and so are faults in the tests that need a real model.

## prerequisites

- Sprints 217 to 227 and 229 to 233, each closed with a green run on GitHub.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (the rows of the modules named, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md` (7 to 10)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (T27), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md`
- the closes of sprints 197 to 233

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Content assertions

- `ls scripts/baselines/entries | wc -l` prints 0.
- Each item above has its command, its exit code and its last line in the close, or the card that now owns it.

### Command exit codes

- Each command above: 0.

## observation contract

The packaged session above: its record kinds in order, its trace tags, and a screenshot of the window after the review run.

## done criteria

The program built from this commit starts, runs a session and stops, and nothing this stage put off is without an owner.

## notes

The only full run of the stage.

## self-review checklist

- [x] Scope names one concept, the end of the stage.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every assertion is a command or a count.
- [x] An observation contract is present.
- [x] No code of its own.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-stage-five-ends -b card/stage-five-ends modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/stage-five-ends.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/stage-five-ends/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Leave no background job running; stop only processes this card started.

## the tests to run

All of them, once: the full tests of both repositories, the whole Electron gate set, the golden master and the packaged app. This is the one sprint of the stage that runs them. After a fix, the failing test and the tests of the changed code run again, not the whole.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Run 2026-12-13 on substrate-ui `16febcbf` (the product code of every later commit is the same: the later ones touch the harness, the tests and documents) and substrate `b6d07460`, with HOME, SUBSTRATE_HOME, SUBSTRATE_DAEMON_SOCK, SUBSTRATE_DAEMON_PORT and SUBSTRATE_TRACE_DIR on temporary folders. GitHub's run of the closing commit is not in this text.

Commits: observation tool `a237701a`, `0994846b`, `28d427be`, `16febcbf`, the damaged-record scene `72d31eb6`; fixes `f33488fb` (the session-shapes fixture, 227), `ed9eb860` (a gate launch names its own socket), `dceea9b8` (the packaged smoke reads the backend's command line); `ed192cc2` the sprint 204 addendum.

| Item | Command | Exit | Last line |
|---|---|---|---|
| substrate-ui tests, coverage | `coverage run --branch -m pytest ../card-stage-five-ends/tests` | 1 | 1 failed, 2082 passed, 10 skipped, 1 xfailed in 498.51s; total 83%, `coverage report` exit 0 against floor 74; the one failure is a real-model test, below |
| substrate tests | `coverage run --branch --source=src/substrate -m pytest -m "not realmodel and not swebench_harness"` | 0 | 1568 passed, 6 skipped, 19 deselected in 302.28s; src/substrate 91% |
| specs | `npm run test:unit:coverage`; `npm run test:harness-library`; `npm run signals` | 0 | 460 pass; 13 pass, 1 skipped; vocabulary 0.87, 182 tags |
| section 7, substrate-ui | `uvx pre-commit@4.7.0 run --all-files` (21 hooks); `lint-imports`; `npm run cycles`; `npm run dup`; `audit-ci`; `check_coverage.py`; `npm run build` | 0 | 21 Passed; 6 contracts kept; unmapped 0, mapped more than once 0 |
| section 7, substrate | ruff, ruff format, mypy, `.githooks/pre-commit`, `lint-imports`, `check_package_names`, `check_string_loads`, `conformance --no-perf`, `check_deprecated_preserved` | 0 | 5 contracts kept; 137 files with no mypy issue |
| Electron gates | `npm run gates:electron` on the development build (`node_modules/electron` started on `.`; `SHAKEOUT_APP` was not set for this run) | 1 | 148 ok, 24 failed, 1 known failing; the 24 are fixed and pass: 3 by `f33488fb` (the fixture lacked `on_session_created`, required since 227), 21 by `ed9eb860` (a SUBSTRATE_DAEMON_SOCK in the caller's environment split the daemon from the gate's relay); `editor_save` held until stage 7; the first run's environment was wrong (it exported SUBSTRATE_DAEMON_SOCK, so the daemon listened off the relay of every gate that has one) and 22 gates that use the relay passed while watching nothing, so they ran again in a HOME-and-UV_CACHE_DIR-only environment on `ed9eb860`: 21 ok and `editor_save`, which fails only on its known ground (the save made after the session ended is the one write missing from the record: 5 of the 6 `FileWritten` expected). The 24 failed gates also ran twice. `launchArgs` and every other starter under `harness/` now drop SUBSTRATE_DAEMON_SOCK, _PORT, _HOST and SUBSTRATE_TRACE_DIR (`f37d227c`) |
| the rest of the gate index | `run_gates --names` over 31 entries: connection_baselines, tasks_gate, language_load, file_service_parity, pool_lanes, request_deadlines, search_worker_stall, search_worker_pool, test_server_address, vm_smoke, window_host_requests, window_host_connection_reuse, window_host_parsing_and_paths, main_import_clean, menu_commands_agree, message_refused_order, narrow_text, renderer_crash_recovery, sent_message_chips, session_hunks, trace_inherit, cold_boot, slash_router, bundle_picked, attach_existing, refused_turn, refused_open, stream_reconnect, cli_discovery, cli_version_picker, two_installs | 1 | 30 ok; `two_installs` failed (below) |
| golden master | `npm run golden-master` | 0 | ok, 3 records, every stream identical to its capture |
| package | `npm run pack:dev` | 0 | dmg built |
| packaged smoke | `SMOKE_UNSIGNED=1 npm run smoke:packaged` | 0 | ok, kimi-k2.7-code:cloud turn parked, Structure graph populated; it failed with exit 5 until `dceea9b8` |
| packaged session | observation below | 0 | 93 record events, 249 trace rows |
| real model | `pytest -m realmodel` in both repositories; `handoff_live` (packaged app); `tool_delegate_many` | 0 | 28 passed (substrate-ui), 16 passed (substrate); handoff_live: rare 0, eager 0 topology calls, ok; tool_delegate_many ok 1/1. Every one of these used `kimi-k2.7-code:cloud`, an Ollama cloud model, through the signed-in Ollama install on this machine, and so did the packaged smoke; none used a Claude, Codex or Cursor account |
| coverage on changed lines | `diff-cover --compare-branch=main` | 0 | Python 84% of 12,531 lines (1,977 missing); TypeScript 42% of 10,483 lines (6,076 missing). Both halves stop a pull request to `main` today (it asks 90%); master plan section 11 has the counts by folder. Nothing decides on them here |
| fold | `python3 scripts/fold_entries.py` | 0 | 0 entries folded; `ls scripts/baselines/entries \| wc -l` prints 0 |

The real-model failure of the first pass, `test_background_bash_real_model.py::test_model_runs_supervises_and_stops_a_background_server`, in counts: the suite run 1 of 1 failed (the model made `bash`, `bash_output`, `bash` and `bash` calls and never `bash_stop`); alone, 2 of 10 failed and then 1 of 5; the same test before the stage (`test_realmodel_background_bash_103.py` in the old pair) failed 1 of 12 and then 0 of 5. That shows no difference and does not rule one out. The first prompt and the tool descriptions in a new and an old record, compared line by line after the port and folder names were made alike, are identical. The test ran the model once and held the product to a choice of tool; it now runs the model up to three times, passes when one try takes all four steps (a background start, `bash_output`, a fetch that reads the file, `bash_stop`, the port freed, no task running) and fails if any call the model made in any try got a wrong result. The product's part is proved without a model by `test_background_four_steps.py`, the same four steps with scripted calls. Four runs of the two tests passed.

The packaged session (the app of `16febcbf`, deterministic driver, bundle `standard-low`, role `planner`, skill `dellm`, a file and a folder attached, a review run that ended `done`): record kinds in order, with repeats folded: RunStarted, TriggerFired x2, ProducerStarted, SessionStarted, ProducerCompleted, ProducerStarted, PromptFragment x7, ProducerCompleted, then three turns of UserMessage, TranscriptCompacted, PromptComposed, ModelReply, LanguageProfile x4, Returned, TerminationMatched, the third with ToolCall, TopologyRunStarted and ToolResult between ModelReply and the end, then SessionEndRequested, SessionEnded, RunFinalised. Trace tags: SERVER_SPAWNED, SERVER_BOUND, SERVER_STARTED, STORE_SCANNED, SESSION_CREATED x2, TURN_ACCEPTED x7, SESSION_EDITED, API_REFUSED, APPLICATION_RUN_STARTED, APPLICATION_RUN_FINISHED, SERVER_STOPPED, with the window's RUN_STARTED, PANE_OPENED (cause run), RECORD_OPENED and the rest. The screenshot after the review run shows the session in pane 1 and the review's reply in pane 2. The trace sprint 200 owed: in the packaged app, `editor_context_menu` and `editor_drag_chips` exit 0, and each trace reads EDITOR_CHIP_ADDED (folder), TURN_SUBMITTED, FILES_LISTED_ALL 2 ms later, TURN_ACCEPTED 1 to 3 ms after that with `by_reference` 0. The Rubber Duck Pass of sprint 204 is in `sprint-204-CLOSEOUT-ADDENDUM.md`.

The comparison of the program before and after the stage, with this tool, 21 scenes: each difference is a change a stage 5 sprint made on purpose (210, 221, 225, 219, 229, 227, 233) or a card of the stage's later part (the folder attachment's listing from the page, `52a2c69b`; role prompts moved, `d242044e`); one defect, a refused PATCH reporting `_apply_patch`, was fixed in the commit that heads the branch.

Not run: `two_installs` was started by the gate list and failed at its `open` of `dist-electron-next/mac-arm64/Substrate Next.app`, which does not exist. Its process had the scratch HOME (the command exported `HOME` to a folder of this run, and `os.homedir()` follows `HOME`). It read the process list with `ps` (it found the installed app running, by its command line only), counted sessions and log boots under that scratch HOME, where there are none, and made an empty folder under `runs/packaged`, since removed; it opened and wrote nothing of the installed app or of `~/.substrate`. It was not run again. The ten tests of substrate-ui behind `SUBSTRATE_LIVE_DRIVER_TESTS=1` were not run, because they drive signed-in Claude, Codex and Cursor accounts: `test_harness_driver_profiles.py` (a Codex turn, three driver turns, a Claude turn and commit) and `test_compaction_real_drivers.py` (four runs) and `test_length_tone_real_model.py` (one call). Of substrate's 19 tests deselected, 16 are `realmodel` and ran against the local Ollama; the other 3 are `swebench_harness` tests, which need the benchmark's Docker images and were left out.

Owned elsewhere: 232 (`chat` loses its reply when piped input ends at once) and 233 (a damaged byte inside a record) were answered and closed in their own sprints. The three statements of 2026-12-13 in `KIT_DIARY.md`, `WORKING_AGREEMENT.md` and `README.md` were read against these results: "sprint 228 puts one script there" is true (`harness/observation/`), and `README.md` now names the tool.

## close

Closed 2026-12-13. The results stand in the table above. The supervisor read every commit. The real-model background test was tightened last (a456ba4e): a port or a task left after an ok bash_stop fails it in every try. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (ac0c7250) and passed.

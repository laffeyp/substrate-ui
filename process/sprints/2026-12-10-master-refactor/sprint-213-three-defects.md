---
id: 213
card: orchestration O-23, O-24, O-26
status: closed
phase: 5
pass_kind: functional
---

# Sprint 213 — three defects: a branch reset, an unanswered MCP call, a rule written three times

## scope

Cards orchestration O-23, O-24, O-26 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Three defects of the orchestration plan, each in one file that no other card has open. For each: a failing test in its own commit, then the fix in the next.

**O-24. A session's branch resets a branch that exists.** `make_worktree` in `orchestration/workspace/git_rules.py` runs `git worktree add -B <branch>`, and `-B` moves an existing branch to `HEAD`. A session opened on `feature`, when `feature` is ahead and not checked out, drops its commits from the branch. Use `-b` for a new branch, and check out an existing one as it is. A branch checked out in another worktree still fails with git's own message. Test in a scratch repository: the commits of an existing branch are still on it, and the worktree holds them.

**O-26. An MCP call against a step that is ending raises.** `handle_jsonrpc` in `orchestration/mcp_channel.py` reads the channel under its lock and then puts the call on the channel's loop outside it. If the loop closed in between, `run_coroutine_threadsafe` raises `RuntimeError` and the daemon answers 500. Answer the `_NO_RUNNING_STEP` error the module already has, and leave no coroutine that was never awaited. Test with a closed loop.

**O-23. Which reply closes a turn is decided in three places.** `records/session_record.py` has two rules: `is_final_reply` takes any reply that is not a tool call, and `turn_pairings` takes `end_turn` or `wrap_up`. `language/view.py` repeats the second as `_FINAL_STOPS`. The rules differ on purpose or by accident: say which, with a stop reason that tells them apart and what each reader then does. Then each rule is one function in `session_record.py` with a name that says what it decides, and `view.py` calls the one it repeats. Behaviour does not change. Test: the view's lanes over a record with a `wrap_up` reply equal today's.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 207 and 208.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the three modules, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (O-23, O-24, O-26, check 3.9)
- `orchestration/workspace/git_rules.py`, `orchestration/mcp_channel.py`, `orchestration/records/session_record.py`, `orchestration/language/view.py`, `lines.py`, and their tests
- `git help worktree`, the `-b` and `-B` entries

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- A new branch, a running step and every turn's closing reply behave as they do today.

## artifact contract

### Files created

- `tests/orchestration/workspace/test_defect_existing_branch.py`, `tests/orchestration/mcp_channel/test_defect_closed_loop.py`, `tests/orchestration/language/test_defect_final_reply_rule.py`.

### Files modified

- `orchestration/workspace/git_rules.py`, `orchestration/mcp_channel.py`, `orchestration/records/session_record.py`, `orchestration/language/view.py`, `WORKING_AGREEMENT.md` where a row states the old rule.

### Content assertions

- `git grep -n '"-B"' -- orchestration` prints nothing.
- `git grep -n '_FINAL_STOPS' -- orchestration` prints nothing, and `StopReason.WRAP_UP` is compared in one place under `records/` and `language/`.
- `git log` shows each test before its fix, and each test fails at its own commit (O-23's may pass: it pins behaviour that does not change; say so).

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `npm run signals`, the checkers (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`, `check_complexity`, `check_dead_code`), and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- Through a served daemon with a temporary state folder: open a session on an existing branch that is ahead, and read the branch with git before and after. One MCP call to a session whose step has ended: the JSON-RPC error, and no 500.
- No screen changes, so there is no screenshot.

## done criteria

A session never moves a branch it did not make, an MCP call to an ending step gets an answer, and each rule for a closing reply is written once.

## notes

Three small fixes in one sprint: each is one file and one test, and none depends on another.

## self-review checklist

- [x] Scope names three defects, each verified in the code on 2026-12-13.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Four files for three defects, in separate commits; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-three-defects -b card/three-defects modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/three-defects.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/three-defects/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. O-24: a session on an existing branch checks it out as it is, and a new branch is made with -b; the branch keeps its commits. O-26: an MCP call to a step whose loop has closed is answered with the no-running-step error, HTTP 200, not a 500. O-23: the stop reasons that close a turn are one function, is_closing_stop_reason, and the language view calls it; behaviour is unchanged and a test pins it. The tests of O-24 and O-26 failed before their fixes. Rubber Duck Pass: no model step ran, so the pass read the six envelopes of the O-23 test. Two tool_use replies have no ToolCall, a shortcut of the test data. Vocabulary gap, recorded: ModelReply.stop_reason is a plain string though StopReason is a closed set, so an imported value outside the set is a final reply by one rule and not by the other. Checks pass on the merged tree.

Correction, 2026-12-13. GitHub's run of this sprint's merge failed, on the two tests sprint 210 had broken. The close said the checks passed; it was written before that run ended.

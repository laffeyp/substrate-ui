---
id: 232
card: defect found by sprint 228's list
status: pending
phase: 5
pass_kind: functional
---

# Sprint 232 — chat prints its last reply, and says when a turn is refused

## scope

`python -m command_line chat` given piped input that ends at once prints no reply. On 2026-12-13, against a served daemon with the deterministic driver, the reply was missing in three runs of three; with the input held open for five seconds it was printed. A thread reads the session's events and prints them (`chat_stream.sse_stream`); at the end of input `_repl` ends the session, sets the stop event and returns, and the process leaves before the thread has drawn the reply.

The stream ends by itself: it returns when it reads `RunFinalised`, which an ended session writes. So the loop waits for the thread after the session has ended, up to a limit, at the end of input and after `/exit` alike.

The second defect stands beside it. `daemon_client.turn` returns the answer of a refused turn as if it were a turn, so the `turn failed` line of `_repl` can never print: a 410, 429, 500 or 503 says nothing to the person. `turn` raises `DaemonError` for a status that is not 200, as the other calls do, and the line prints.

## prerequisites

None. Sprint 198 moved this code unchanged.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (the rows of `command_line/`)
- `command_line/chat.py`, `chat_stream.py`, `daemon_client.py`; every caller of `daemon_client.turn`
- `tests/orchestration/command_line/`; `/private/tmp/claude-501/s/562307510800/scratchpad/chat-and-damaged/probe.py`, which shows the defect

## signal contract

### Emits

None.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files modified

- `command_line/chat.py`, `command_line/daemon_client.py`; their tests; the registry row if an interface changes.

### Content assertions

- The failing tests are committed first: the command run as a process with piped input that ends at once prints the reply, for the end of input and for `/exit`; a refused turn prints its status and error.
- The process exits within the limit when the stream never ends.

### Command exit codes

- `lint-imports`, ruff, mypy, the checkers, and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

The command itself, as a process against a served daemon with a temporary state folder, before and after: piped input that ends at once, ten runs; piped input with `/exit`; a turn on a session that has ended. For each, its output and its exit code.

## done criteria

A script can pipe a question to `chat` and read the answer.

## notes

The client falls back to TCP port 8765, where the installed app may listen. A test or an observation sets `SUBSTRATE_HOME`, `SUBSTRATE_DAEMON_SOCK` and `SUBSTRATE_DAEMON_PORT`, each to its own temporary value.

## self-review checklist

- [x] Scope names one concept: what `chat` prints of a turn.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a test.
- [x] An observation contract is present.
- [x] Two files.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-chat-prints-its-last-reply -b card/chat-prints-its-last-reply modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/chat-prints-its-last-reply/`. Push the branch after each commit; merge nothing. Never `--no-verify`, never `git stash`. A commit message says what changed and carries no attribution of any kind. Leave no background job running.

## the tests to run

The tests this card changes and those the script above lists. Never the full suite.

## signal report

The commits, each command's exit code and last line, the observation, the Rubber Duck Pass, and anything not done.

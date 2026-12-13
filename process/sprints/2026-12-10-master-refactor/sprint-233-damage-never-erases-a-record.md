---
id: 233
card: defect found by sprint 228's list
status: closed
phase: 5
pass_kind: functional
---

# Sprint 233 — damage inside a record is refused, and nothing after it is erased

## scope

On 2026-12-13, against a served daemon with the deterministic driver: a session with three turns, 71 lines in its open segment, one byte of line 35 changed, then a fourth turn. The daemon answered 200 and `parked`. The file went from 240,752 bytes to 176,420, and one of the person's three messages was gone with every line from 35 on. Nothing said so.

`framing.recover` (`substrate/src/substrate/kernel/log/framing.py`) takes the first line that is unterminated, unparseable or fails its checksum as the end of the record, and `_recover_hot` (`record_reader.py`) truncates the file there. That is right for a torn tail, where a crash cut the last write short and nothing follows. It is wrong where good lines follow: that is damage, and the code says so itself for a sealed segment, where it raises `CRCMismatchError`. `has_torn_tail` sees only a missing last newline, so the boot scan does not notice either.

The rule: a bad line with any complete line after it that passes its checksum is damage, not a torn tail.
- Recovery raises for damage, with the segment, the line and the sequence number it expected, and does not touch the file. A true torn tail is cut as today.
- `read_record` raises for damage in the open segment as it does in a sealed one. A reader that follows a live record (`log/live.py`) gives what stands before the damage, as today; settle from the code whether it can tell damage from a line still being written, and say which.
- In substrate-ui a turn, an input appended between turns and an end on such a record are refused and not written, the turn with the 410 `record_torn` that `routes_turn.py` already answers for a record it cannot resume. The end answers the same and the session reads `interrupted`, before and after a restart. A delete still works.
- The person is told. Find what the page shows today for `record_torn`, for a turn and for an end, in the running app. If it shows nothing a person can act on, the words are part of this card, in the tone canon; the turns before the damage stay readable.

A damaged last line with nothing after it cannot be told from a torn tail, and is cut as today: the record loses that one line.

## prerequisites

None in stage 5. Sprint 227 edits `routes_turn.py` and `routes_edit.py`: merge it when it has landed.

## context_files

- `sdd-kit-3/AGENTS.md`; both repositories' working agreements (the registry rows of the modules named)
- substrate: `src/substrate/kernel/log/` whole, `src/substrate/kernel/runtime.py` and `external_event.py` where they recover a record, `src/substrate/conformance/record_checks.py`, the specification's sections 3.3 to 3.6, the tests of recovery
- substrate-ui: `orchestration/registry/record_status.py`, `registry/catalog.py` (the boot scan), `turns/dispatcher.py`, `inputs/append.py`, `session_ending.py`, `session_errors.py`, `daemon/sessions/routes_turn.py`, `routes_end.py`; the page's handling of a refused turn and a refused end
- `/private/tmp/claude-501/s/562307510800/scratchpad/chat-and-damaged/probe_middle.py`, which shows the defect, and `damage.py`

## signal contract

### Emits

None new. A refused request writes the `API_REFUSED` it writes today.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified.
- A record with no damage reads, resumes and recovers byte for byte as before; a torn tail is cut at the same byte.

## artifact contract

### Files modified

- substrate: `kernel/log/framing.py`, `record_reader.py`, and what reads them; the specification's text on recovery; the changelog.
- substrate-ui: the modules above that must answer it.

### Content assertions

- The failing tests are committed first. Substrate: damage in the first, a middle and the last line but one of the open segment; each raises, and the file's bytes are the same before and after a read, a recovery, a resume and an injected event. A torn tail and a damaged last line: as today.
- substrate-ui: the turn, the appended input and the end are refused on a damaged record, the file's bytes do not change, and a restart reads the session as interrupted.
- The check costs no second pass over a record that has no bad line.

### Command exit codes

- In each repository: `lint-imports`, ruff, mypy, the checkers, the changed tests and those that import a changed module, with `-m "not realmodel"`: 0. `npm run signals`: 0.

## observation contract

Through a served daemon with a temporary state folder, before and after: the session above with its damaged line, a turn, an end, a restart, a delete. For each: the answer, the size of the file and its count of `UserMessage` lines, and the trace. Then the app built from the branch, with the same damaged session open: a screenshot of what the person sees after sending a turn.

## done criteria

No damaged byte costs a person a line that was still good, and the person learns that the record is damaged.

## notes

A repair that keeps the good lines after the damage is not part of this card. The file is left whole, so one can be written.

## self-review checklist

- [x] Scope names one concept: damage inside a record.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a test.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. The library's rule and the program's answer to it land together; logged under hard rule 6.

## where to work

`mkdir "/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-damage-inside-a-record"`, then from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-damage-inside-a-record/substrate -b card/damage-inside-a-record modular-refactor`, and from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-damage-inside-a-record/substrate-ui -b card/damage-inside-a-record modular-refactor`, then link `node_modules` there from the main worktree. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/damage-inside-a-record/`. Push both branches after each commit; merge nothing. Never `--no-verify`, never `git stash`. A commit message says what changed and carries no attribution of any kind. Leave no background job running; stop only processes this card started.

## the tests to run

The tests this card changes and those that import a changed module. Never the full suite.

## signal report

The commits, each command's exit code and last line, the observation before and after, the screenshot's path, the Rubber Duck Pass, and anything not done.

## close

Closed 2026-12-13. Damage inside a record is refused, and nothing after it is erased. In substrate a bad line with a good line after it raises `SegmentDamagedError`, a public `CRCMismatchError` that carries the segment, the line and the sequence number expected there; every reader of the open segment raises it, and no byte of the file changes. A torn tail, and a bad last line with nothing after it, are cut at the same byte as before, and a record with no bad line is still read once. A recovery that raises frees the record's lock. `tail`, `narrate` and `inspect` end with one line of error.

| A session of three turns, one byte of line 35 changed | Before | After |
|---|---|---|
| a fourth turn | 200, `parked` | 410 `record_torn`, the place and the reason |
| the open segment | 240,765 to 176,431 bytes | 240,873, unchanged |
| the person's messages in it | 3 to 2 | 3 |
| an end | 200, one message left | 410, unchanged, `SESSION_ENDED` `torn` |
| an edit recorded on the session | 200, the file cut | 410, unchanged |
| the status after a restart | `ended` | `interrupted` |
| a delete | 204 | 204 |

In the app a refused turn and a refused end each write a warning row, where the end had closed the pane and said nothing; a refused save says why above the text, which stays in the editor, where it had said nothing for any refusal but a stale file. The gate `damaged_record` drives the three and fails on the old page. One damaged record no longer empties the record list: it is a row that says so. A record's views, the language view, a turn that quotes earlier events and an attached event refuse in the same words, where each had answered 500. `chat` prints the sentence and not the body. The failing tests were committed first. The gate and the golden master passed on the branch before the merge, run by the supervisor.

A builder's mistyped command ran substrate's whole suite once during this sprint (1,564 passed), against the rule of one full run a stage.

**Rubber Duck Pass.** No tag is added. The trace of the refused turn reads `TURN_ACCEPTED`, then `API_REFUSED`: the route accepts a turn before the record is opened (order, `recorded`, as for every refusal under the session's lock). The end writes `SESSION_ENDED` `torn` and `API_REFUSED`. Observation: a damaged session opens with "a message continues the session", which the next message refutes (tone trace, `deferred` to daemon DM19, stage 6, whose one follow route can hand on the follower's `damage`). The damaged part is left whole in the file and no repair exists (`recorded`; the card says so). The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (3f1f3954) and passed.

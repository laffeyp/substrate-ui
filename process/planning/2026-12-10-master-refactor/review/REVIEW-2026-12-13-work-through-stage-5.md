# REVIEW 2026-12-13: the work through stage 5

Read and run on clean clones of `modular-refactor`: substrate `b6d07460`, substrate-ui `ac0c7250`. The one later commit, `db9e9394`, changes only sprint 228's card. The plan read is the one on this branch.

**Verdict.** Stage 5 is built as planned, and the suites, contracts and gates pass. Every stage 5 card has a closed sprint or is true in the code. Four defects need a fix; a small script reproduced each. At least the first two are older than stage 5 and moved with the code. No stage 5 regression was found.

## What was run

| Check | Result |
|---|---|
| substrate tests | 1,568 passed, 6 skipped, 19 deselected |
| substrate-ui tests | 2,067 passed, 1 failed, 10 skipped, 1 expected failure (O-18). The failure is `test_recent_workspaces_hides_stored_temp_rows`, which expects the repository to lie outside a temp folder; the clone lies in one |
| specs | 460 passed |
| import contracts | substrate 5 kept, substrate-ui 6 kept |
| ruff, format, mypy, conformance (`--no-perf`), build, lint, cycles | pass |
| size, names, private imports, gate index, dead code, complexity, server references, plan coverage, breakdown | pass |
| golden master | pass |
| Electron gates | 15 of 16 pass. `editor_save` fails; it is in `knownFailing` until O-18, stage 7 |
| GitHub CI | passes on both tips |

## Findings

### 1. One edit can be written to a session's record several times

`orchestration/inputs/append.py:68-82`. `append_event` queues `_inject` on the run's loop and waits one second. On a timeout it goes round again and queues another, and the first stays queued. When the loop frees, each one writes the event.

Reproduced with a stand-in runtime whose loop was blocked for 2.6 seconds: one call wrote the event 3 times and returned `written: live`. Each late callback then raised `InvalidStateError`, because its future was already finished. A save made in the editor during a busy turn takes this path (`daemon/workspace/routes_write.py:132`).

The old `session/registry.py` had the same loop. DM25 (stage 7) refuses a repeated save id; its row speaks of two requests, and this is one request.

Fix: queue the callback once and keep waiting on that future, or cancel the future on a timeout and have `_inject` start with `fut.set_running_or_notify_cancel()`. Add the blocked-loop case to DM25's tests.

### 2. A build's report misspells the first changed file

`orchestration/session/run_report.py:61-63`. `_git` strips its whole output, and `git status --porcelain` starts an unstaged edit with a space. The first line loses that space, and `line[3:]` then cuts a letter of the name.

Reproduced: an unstaged edit of `server.py` is reported as `erver.py`. A staged rename is reported as one file named `old.py -> new.py`. The calling model receives these names in `TopologyRunEnded`. The tests use a new file, whose line starts with `??`, so they pass. The old `session/run.py` had the same lines.

Fix: read `git status --porcelain -z` without stripping, and take the new name of a rename.

### 3. Polling a failed application run answers `finalised`

`orchestration/applications/one_shot_runs.py:368-373`. `_read_tail` answers `finalised` for any record that ends in `RunFinalised`. The kernel also writes `RunFinalised` when a run fails, with an `error` in its payload.

Reproduced: a run whose `Runtime.run` returned `failed` reads as `finalised`. The status route and `run_topology_poll` both use this answer, so a model that started the run in the background is told it succeeded. A caller that waits for the run gets `failed`. The old route read the tail the same way.

Fix: answer `failed`, with the error, when the last event's payload carries one.

### 4. The live follower passes over damage in a sealed segment

`substrate/src/substrate/kernel/log/live.py:56-96`. The module says the follower gives the frames before the damage. With a bad line in a sealed segment it goes on to the next segment.

| Bad line, in a record of seq 0 to 7 | Follower gave | `damage` | `read_record` |
|---|---|---|---|
| seq 2, inside the sealed segment | 0, 1, 5, 6, 7 | set; a second poll names seq 8 as the one expected, not 2 | raises |
| seq 4, last line of the sealed segment | 0, 1, 2, 3, 5, 6, 7 | `None` | raises |

A segment is sealed at 64 MiB, so only long records meet this. Both event streams in `daemon/sessions/routes_events.py` send what the follower gives, and neither reads `damage`. Sprint 233 left the second half to DM19 (stage 6).

Fix: stop at the first damaged segment, treat any bad line in a sealed segment as damage, and keep the first message. Do it before DM19 builds on `damage`.

### 5. Small faults

- `orchestration/registry/name_index.py`, `claim`: memory takes the new name before the manifest is written. With the write made to fail, `by_name("alpha")` still named a session that does not exist. Set `_by_name` after the `yield`.
- `orchestration/registry/manifest.py:157`, `replace`: it merges its arguments into the file's keys, so `update(parent=...)` is dropped without an error. No caller passes `parent` today. Use `msgspec.structs.replace`, or refuse an unknown key.
- The plan still bars what sprint 223 chose to keep. Check 3.3 of the orchestration plan finds `child_root` in `delegate_tool.py` and `run_topology.py`, and the write of `composite_of` in `registry/manifest.py:100`; master section 7 bars `composite_of` outside the `ParentLink` module. Sprint 223's reason is sound: an older app would erase a new key. Write the exception into both checks.

## The nine findings of the stage 4 review

| # | Finding | Now |
|---|---|---|
| 1 | Cards of stages 1 to 4 unbuilt | The open list is empty. The live defects are fixed in `9f3fbfee`, controller 14 in `ff9b3493` |
| 2 | Ollama fails on the first 429 or 503 | Fixed: the reproduction answers on the second request for both |
| 3 | The unverified mark is lost at the step budget | Fixed: reproduced |
| 4 | `inspect_record` paging by cursor alone | Fixed: the second page returns events |
| 5 | Formatting | Done: Prettier passes on every `.ts` and `.tsx` file but the generated ones |
| 6 | Baseline entries for deleted files | Fixed: the disposition says the checks now fail on one, and they pass |
| 7 | Tests 1-X2 and 2-R7 | Done, by the disposition |
| 8 | Docstrings naming gone modules | Done, by the disposition. `docs/tool-loop/tool-loop-agent.md:96-97` in substrate still imports `substrate.topologies.tool_loop`, which is gone |
| 9 | The read cap counts characters | Fixed: the capped read is 47,231 bytes against 65,536 |

## Stage 5 cards that no sprint's card line names

Substrate tests 1-M6 and 2-M2: sprint 201 moved the session tests, and no test in substrate imports the session package. 2-R2: closed on evidence in sprint 230. Building blocks E3: no file under `tests/kernel` or `tests/library` imports `examples` or `research`.

## What bars a merge to main

Sprint 228 measured changed-line coverage against `main` at 84% for Python and 42% for TypeScript. A pull request asks for 90%. Master section 11 records this.

---
id: 37
status: pending
phase: 1
pass_kind: implementation
---

# Sprint 37 — vocabulary 0.86: emit sites and field notes name the daemon's modules

## scope

The vocabulary, 0.85, names `server.py` as the emit site of 21 tags and in three field notes. Chain A moved 15 of those sites, and all three fields, into `daemon/`. One patch-sized version, 0.86, names where each tag is now emitted, through one typed proposal and a rationale doc. No tag, field, enum value or rule changes in shape, and `tag_count` stays 175. This is the second of the two items deferred to chain A's end (the 2026-12-08 deferred entry).

## prerequisites

- 36 (the complexity check)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `web/vm/signals/versions/0.85.json` (the 21 tags this card names), `web/vm/signals/versions/0.85-rationale.md` (the pattern), `web/vm/signals/proposals.json` (its last three entries), `scripts/gen_signals.py` lines 1–35

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. Run every command in the foreground. Do not run `npm run test:py`, which the Supervisor runs.

## what the Supervisor checked before this card

- `web/vm/signals/versions/current.json` is a symlink to `0.85.json`. A bump adds `0.86.json` and `0.86-rationale.md`, points the symlink at `0.86.json`, appends a proposal to `proposals.json`, and regenerates three files: `signals_gen.py`, `web/vm/signals.gen.ts` and `electron/signals.gen.ts` (`VOCAB_VERSION`). Sprint 717's bump (`18a1b69b`) did exactly this. `tests/test_signals_generated.py` fails when a generated file is stale.
- **Where each tag is emitted today**, read from the code:

  | Tag | Emitting function |
  |---|---|
  | `SESSION_CREATED` | `daemon/sessions/routes_open.py` `session_create`; `daemon/sessions/routes_agent.py` `agent_turn` |
  | `TURN_ACCEPTED` | `daemon/sessions/routes_turn.py` `session_turn`; `daemon/sessions/routes_agent.py` `agent_turn` |
  | `API_REFUSED` | `daemon/exchange.py` `Exchange.send` |
  | `SERVER_FAULTED` | `daemon/exchange.py` `Exchange.fault` |
  | `SERVER_STOPPED` | `daemon/process.py` `_shutdown_sequence` |
  | `RUN_FAULTED` | `daemon/runs/routes_topology.py` `topology_run`'s nested `_run_background` |
  | `SERVER_UNCAUGHT` | `daemon/trace.py` `install_fault_hooks` |
  | `FILES_LISTED`, `FILE_READ` | `daemon/workspace/routes_read.py` `session_files` |
  | `FILE_BYTES_READ` | `daemon/workspace/routes_read.py` `session_bytes` |
  | `FILE_LINES_READ` | `daemon/workspace/routes_read.py` `session_lines` |
  | `FILES_WATCH_OPENED`, `FILES_WATCH_CLOSED` | `daemon/workspace/routes_read.py` `session_files_watch` |
  | `DIFF_READ` | `daemon/workspace/routes_read.py` `session_diff` |
  | `FILE_WRITTEN` | `daemon/workspace/routes_write.py` `session_file_write` |
  | `FILES_LISTED_ALL` | `daemon/workspace/routes_search.py` `session_files_list` |
  | `FILES_FOUND` | `daemon/workspace/routes_search.py` `session_find_names` |
  | `FILES_SEARCHED` | `daemon/workspace/routes_search.py` `session_search` |
  | `FILES_REPLACE_PREPARED` | `daemon/workspace/routes_search.py` `session_search_replace` |

- `SERVER_STARTED` (`server.py main, after the port readback`) and `STORE_SCANNED` (`server.py main, _run_boot_scan`) are still true, and do not change.
- Since sprint 3, `fault_where` counts frames in `server.py` and in every file under `daemon/`. Since sprint 31, `API_REFUSED.cause` names a route function, an answer function or a `do_*` method in `daemon/`.

## the one commit

1. **`web/vm/signals/versions/0.86.json`**, a copy of `0.85.json` with these changes:
   - `vocabulary_version` `"0.86"`, `locked_at` `"2026-12-09"`, `locked_by` `"modular refactor sprint 37: P-0.86-DAEMON-SITES"`, `supersedes` `"0.85"`.
   - **`emit_site`.** For each tag in the table above, the `server.py <...>` part of `emit_site` becomes the file and function the table names. Keep the rest of each note, from `(the daemon's route, until stage 9 removes it)` onward, unchanged. Where the old note named a route, as `SESSION_CREATED`'s `POST /api/session` or `SERVER_STOPPED`'s `SIGTERM path`, keep the route after the function. Some examples:
     - `"daemon/sessions/routes_open.py session_create (POST /api/session); daemon/sessions/routes_agent.py agent_turn (POST /api/agent)"`
     - `"daemon/process.py _shutdown_sequence, on SIGTERM or the app's death"`
     - `"daemon/exchange.py Exchange.send, for every /api/ response of status 400 or over"`
     - `"daemon/workspace/routes_read.py session_files (the daemon's route, until stage 9 removes it); electron/service_host/listing.ts …"`, the rest as before.
   - **`field_types`**:
     - `API_REFUSED.cause`: `function:line in server.py` becomes `function:line in a file under daemon/`.
     - `RUN_FAULTED.where` and `SERVER_UNCAUGHT.where`: `the deepest server.py function the exception passed through` becomes `the deepest function in server.py or under daemon/ the exception passed through`.
   - Nothing else changes. `tag_count` stays 175.
2. **`web/vm/signals/versions/0.86-rationale.md`**, in `0.85-rationale.md`'s form:
   - the title `# Vocabulary 0.86 — P-0.86-DAEMON-SITES` and a first line naming this sprint and `Supersedes 0.85.`;
   - one paragraph per kind of change: the 15 emit sites, and the three field notes;
   - a line that the bump is patch-sized and every record written under 0.85 validates under 0.86;
   - the grounds: project, the 2026-12-08 deferred entry and plan r4 section 3.1; SDD, hard rule 2 and `grammar/PRINCIPLES.md`; practice, n/a;
   - `Ratified.`
3. **`web/vm/signals/proposals.json`**: one entry appended in the last entries' form:
   - `id` `P-0.86-DAEMON-SITES`, `kind` `PAYLOAD_FIELD_PROPOSED`, `layer` 2;
   - `element` naming the 15 `emit_site` notes and the three `field_types` notes;
   - `source` `modular refactor sprint 37; plan r4 section 3.1 (server.py split into daemon/)`;
   - a `rationale` sentence;
   - `ratified` `true`;
   - `ratified_by` `agent-resolved 2026-12-09, sprint 37; grounds: project — the 2026-12-08 deferred entry; SDD — hard rule 2 and grammar/PRINCIPLES.md; practice — n/a`.
4. **`current.json`**: the symlink points at `0.86.json` (`ln -sfn 0.86.json web/vm/signals/versions/current.json`).
5. **The generated files.** `uv run --project ../substrate python scripts/gen_signals.py` regenerates them; only `VOCAB_VERSION` and the version file name may change in them.

Tests: `tests/test_signals_generated.py` and every test file whose name holds `vocab` or `signal` (`ls tests | grep -iE 'vocab|signal'`). Commit: `vocabulary 0.86: emit sites and field notes name the daemon's modules (P-0.86-DAEMON-SITES)`.

## the rules

- Change only the notes this card names. No tag, field, enum value, rule or count changes.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text.

## signal contract

### Emits

- none: no emitting code changes.

### Consumes

- none.

### Invariants

- Every tag, field and rule of 0.85 is in 0.86 with the same shape. A script comparing the two files, with `emit_site`, `field_types` text and the four header fields set aside, finds them equal. Run that comparison and report it.

## artifact contract

### Files created

- `web/vm/signals/versions/0.86.json`, `web/vm/signals/versions/0.86-rationale.md`

### Files modified

- `web/vm/signals/versions/current.json` (the symlink), `web/vm/signals/proposals.json`, `signals_gen.py`, `web/vm/signals.gen.ts`, `electron/signals.gen.ts`

### Content assertions

- `grep -c 'server\.py' web/vm/signals/versions/0.86.json` prints 2 (`SERVER_STARTED` and `STORE_SCANNED`), plus any `server.py` in a field note this card keeps. Report every line it prints.
- `readlink web/vm/signals/versions/current.json` prints `0.86.json`.
- `uv run --project ../substrate python scripts/gen_signals.py --check` exits 0.

### Command exit codes

Run each command from the repository root before the commit, reading each exit code from the command itself.

- `git status --short` prints nothing before you start.
- These return 0:
  - `npm run signals`
  - `uv run --project ../substrate python scripts/gen_signals.py --check`
  - `uv run --project ../substrate ruff check .`
  - `npm run build`
  - `uv run --project ../substrate python -m pytest <the test files above, with tests/> -q -p no:cacheprovider`

## observation contract

The Supervisor runs `npm run test:py` and the full gate list at chain A's end, on this version.

### UI driving steps

- none in the sprint. `npm run build` copies `current.json` to `web/dist/vocabulary.json`, which the window, main and the daemon check every emit against.

### Expected log substrings

- `npm run signals` prints its OK line naming 0.86.

### Expected runtime signals

- every gate run at chain A's end writes no `SIGNAL_REJECTED`.

### Expected screenshot / visual state

- none.

## done criteria

`current.json` is 0.86, which names where each daemon tag is emitted today. The proposal and the rationale record the change. The generated files say 0.86. Every command returns its expected code. The commit is on `origin/modular-refactor`, and no background process is left running at report time.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage the seven files by name, commit, and push at once. Write no attribution line.
- Your final message is your report. It gives:
  - the commit's hash and files;
  - each command with its exit code and output tail;
  - the comparison's result;
  - the `server.py` lines left in 0.86;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: 15 notes and three field notes, one version.
- [x] `context_files` covers the pattern and the files a bump touches.
- [x] Signal contract: no emitting code; the shape-equality invariant checked by script.
- [x] Artifact contract is gradable: the symlink, the `--check`, the `server.py` count.
- [x] Observation contract present: the build's copy, and the gates at chain A's end.
- [ ] Sprint sweet spot: seven files, one concept; a vocabulary bump always touches these seven.

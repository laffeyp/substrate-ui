# 5. Workspace

*Branch `modular-refactor`, 2026-12-10.*

*Read in full: `session/structs.py` lines 150–185 in the kernel; `web/app/derive/follow.ts` lines 36–62; `daemon/workspace/routes_write.py` lines 24–40; the header of `electron/service_host/files.ts`; the headers of `follow_fold.ts` and `activity_fold.ts`.*

*Read by grep and signature only: the kernel's `tools/tools.py` and `session/registry.py`; `stream_fold.ts` lines 280–331; `web/app/state/editor.ts`; the other daemon and service-host workspace modules.*

*Not read: `electron/service_host/write.ts` beyond its registry row, `harness/file_service_parity.ts`, and the editor files the earlier review covered (`buffers.ts`, `use_save.ts`, `save_for_send.ts`), whose facts here come from that review.*

## What the workspace is, in the kernel's terms

The workspace is a folder on disk. Producers write it, the person writes it, and git keeps a base for it. The kernel has no noun for it. A session's manifest names the folder. Producers change it as a side effect of tool calls, and the record keeps only partial evidence of those changes.

So the workspace is neither a View of the record nor a store that the record governs. It is a second store, alongside the record, that both actors write. The UI joins it to the record in four places, each with its own rules.

## How the Bus records a file change

Three Producer shapes change a file, and each leaves a different Event on the Bus.

| Who writes | Event on the record | What the Event carries |
|---|---|---|
| A substrate tool (`edit_file`, `write_file`) | `ToolCall`, then `ToolResult` | the call's args: path, a search and replace, or the full content (`tools/tools.py:67–68`, `606`, `630`, `941–952`) |
| A CLI driver's own tool (Claude Code's `Edit`, `MultiEdit`, `Write`, `NotebookEdit`; another CLI's `edit` or `file_change`) | `HarnessToolCall`, then `HarnessToolResult` | args in that CLI's own shape (`session/structs.py`, `HarnessToolCall`) |
| The person, through a View | `FileWritten` | `path`, `old_text`, `new_text`, `view` (`session/structs.py:160–164`) |

The kernel states the person's case plainly. `FileWritten` is "a file a view wrote". The daemon puts it on the record through `SessionRegistry.append_event`. It uses `Runtime.inject_event` during a turn and `append_at_rest` between turns, and "no trigger subscribes" (`structs.py:157–159`).

This answers the glossary's open question 5. A person's save is an Event on the record. In the kernel's own words it is "a file a view wrote", and it is recorded only.

The kernel already calls the editor a View, and it treats a person's save as an Event that nothing reacts to. The person is a writer with no Producer instance, no lifecycle Events and no Trigger. A `FileWritten` holds the whole text before and after. A `ToolCall` holds only the tool's arguments. So the record knows the full contents only for the person's writes.

No kernel `Record` projection turns these Events into "files changed". `record.py`, `session/record.py` and `session/run.py` show none by grep. `session/run.py` builds its report of changed files from git, not from the record (`write_report`, line 61). Every projection of the workspace is therefore the UI's own.

## Daemon

The `daemon/workspace/` package holds:

- `target.py`: the rule that keeps a path inside the folder.
- `read.py`: reading a file as facts and text, as lines, and as bytes, with a line-index cache.
- `listing.py`: the walk and its ignore rules, and the find by name.
- `git.py`: the diff and its hunks against the base.
- `search.py`: search and replace.
- `routes_read.py`, `routes_search.py`, `routes_write.py`: the HTTP routes over these, which also hold the change watch (`routes_read.py:98`).

The write is the one place the daemon joins the two stores in one act. `session_file_write` (`routes_write.py:24`) does three things in order:

1. It writes the new text to a temporary file.
2. It appends `FileWritten` to the record.
3. It renames the temporary file over the target (`os.replace`, line 82).

A session whose record cannot take the edit "still has its file written, off the record" (`routes_write.py:29–30`). The daemon also offers a second write route, `POST …/file/written` (`session_file_written`, line 147), which puts the record half on the record without touching the file. Section 6 of this research covers the callers.

Naming: the folder is `workspace/`, but every route function is named `session_*`, after the URL `/api/session/<id>/…`. The workspace has no address of its own on the wire. It is reached only through a session.

## Hosts: the workspace written twice

The service host reimplements the daemon's workspace in TypeScript, file for file:

| Daemon | Service host |
|---|---|
| `git.py` (289 lines) | `git.ts` (282 lines) |
| `listing.py` (255 lines) | `listing.ts` (353 lines) |
| `search.py` (300 lines) | `search.ts` (632 lines), plus `py_regex.ts` (331 lines) to copy Python's regex |
| `read.py` and the watch | `files.ts` (910 lines) |
| the write in `routes_write.py` | `write.ts` (284 lines) |

The service host writes the file itself. It then asks the daemon to put the record half on the record, through `POST /api/session/<id>/file/written` (the registry's row for `write.ts`).

`files.ts`'s header says it answers "with the daemon's exact JSON", byte for byte. `harness/file_service_parity.ts` (`npm run test:file-parity`) checks that the two agree.

So the workspace's reads, search, diff, walk and write each exist twice, once per language, held together by a parity harness. A window host routes each request to whichever side answers. Python is the reference copy, and the TypeScript copy carries the requests in practice.

## Controller

`StreamFold` counts "writes" in `writeCount` (`stream_fold.ts:281`, `289`, `331`). The test is `env.kind === ToolResult || env.kind === FileWritten`. That counts every tool result as a write, including results of reads, greps and shell commands. It does not count `HarnessToolResult`, which is how a CLI driver's own `Edit` lands.

The editor reads the file again each time the count moves (`Centre.tsx:72`). So "the session has written the file" stands here under the name `writeCount`, and its rule is looser than its name in one direction and narrower in the other. The four `attach.ts` resets set it to 0 (lines 96, 152, 204, 250).

## Window and editor: four joins of the record to the folder

| Join | Where | What it computes | Source it reads |
|---|---|---|---|
| Follow | `derive/follow_fold.ts` (`FollowFold`), `derive/follow.ts`, `editor/Follow.tsx`, `cm/follow_marks.ts`, the store field `follow` (`state/editor.ts:79`) | the edits in flight: path and search text, marked where they will land | call args, read in eight tool dialects by `harnessFiles` (`follow.ts:42–56`) |
| Activity | `derive/activity_fold.ts`, `derive/activity_files.ts` | every workspace file the session's calls touched | call args and grep results |
| Change marks | `cm/change_marks.ts`, the store fields `hunks` and `bufferHunks` | the lines changed against the base | git, through `/diff` (daemon `git.py`, service host `git.ts`) |
| Buffers | `editor/buffers.ts` (`DISK`, `SHAS`, `BASES`, `DIFFS`, `WRITES`) | the text last read from disk, its sha, and the base | disk reads, done again when `writeCount` moves |

Two of the four joins read the record. Neither reads the record for file contents. Both read tool arguments. `harnessFiles` (`follow.ts:42–56`) knows the argument shapes of substrate's tools, Claude Code's tools, and two other CLIs' tools.

That is knowledge about Producers' internals, held in a UI derivation. The kernel draws the same line the other way: `HarnessToolCall` is "a harness driver's call to one of its OWN tools", recorded so the call is visible, not described.

The other two joins read disk and git, and the record only tells them when to look again.

Both record joins exist twice: once as the whole-record function (`followItems`, `activityFiles`) and once as an incremental fold (`FollowFold`, `ActivityFold`). The whole-record versions are now imported only by specs, for example `__tests__/follow.spec.ts:9`, which use them to check the folds. That is one projection with a reference copy, not two live projections.

## "The file as the session last wrote it"

No single place holds it. It exists in five forms:

1. **On disk.** This is the truth. It is read by `read.py` in the daemon and by `files.ts` in the service host: two implementations held to agreement by a parity test.
2. **In the editor's `DISK` map** (`buffers.ts`): the text last read. The editor reads it again when `writeCount` moves, which is any `ToolResult` or `FileWritten`, and never a `HarnessToolResult`.
3. **On the record, for the person's writes only**: `FileWritten.new_text`.
4. **On the record, for the model's writes**: only the call's arguments. `FollowFold` reads the path and search text from them, not the result.
5. **Against git**: the base and the hunks, computed by `git.py` and `git.ts`.

Each implementation of a form counts once. That gives seven computations of a file's current or changed state:

1. disk read, daemon (`read.py`);
2. disk read, service host (`files.ts`);
3. diff, daemon (`git.py`);
4. diff, service host (`git.ts`);
5. the `DISK` cache (`buffers.ts`);
6. `FollowFold`;
7. `ActivityFold`.

Two event shapes say "a file changed" (`ToolResult` from a substrate tool, `FileWritten` from the person). A third, `HarnessToolResult`, is missed by the trigger that rereads the file.

## How faithfully the code states it

- The kernel names the person's write correctly, as an Event from a View, recorded only. The UI's code never uses those words. The daemon calls it "a save", the controller counts it among `writeCount`, and the editor calls it a save.
- The workspace has no noun in the kernel and no address on the wire. The folder `daemon/workspace/` names it. The routes, the service host's requests and the store fields all reach it through "session".
- Whether a file changed is decided by three unrelated rules:
  - `writeCount`: any tool result, or a `FileWritten`;
  - `harnessFiles`: eight tool dialects;
  - git: the hunks against the base.

  No one module owns the question.
- The two-language duplicate is the biggest fact in this area: about 1,500 lines of Python and about 2,800 lines of TypeScript, kept equal by a parity harness of 2,352 lines (plan §3.8.1).

## Facts the synthesis needs

1. The workspace is a second store beside the record. The kernel has no noun for it. The UI joins the two stores in four places (follow, activity, change marks, buffers), each with its own rule.
2. A person's save is `FileWritten`, "a file a view wrote", recorded only (`session/structs.py:157–164`). That answers the glossary's question 5. The person is a writer with no Producer instance.
3. The record holds full file contents only for the person's writes. For the model's writes it holds tool arguments, and the UI parses them in eight dialects (`derive/follow.ts:42–56`).
4. `writeCount` counts every `ToolResult` and misses `HarnessToolResult` (`stream_fold.ts:281`). The editor rereads files on that count.
5. Reads, search, diff, the walk and the write each exist in both Python (`daemon/workspace/`) and TypeScript (`electron/service_host/`), held equal by `test:file-parity`.
6. The daemon's write appends to the record before it renames the file into place (`routes_write.py:24–40`). Off the record, it writes the file anyway.

# Sprint 669 — end-to-end test: the editor's request rate follows the session's write rate

```yaml
---
id: 669
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gap: D01, D02, D06, D07, D09, E01, E02; card 665)
---
```

## scope

Three triggers in the editor turn a session's writes into requests, with no coalescing:

- `Centre.tsx`'s read effect (`:850-956`) lists `writes` as a dependency, where `writes` is the pane's `writeCount` (`:725`), which rises on every `ToolResult` and `FileWritten` (`session_controller.ts:1762`). Each rise re-reads the open file and its diff (`GET /file?as=latin-1`, `GET /diff?path=`, rows D06 and D07). The cleanup marks the read stale; it does not abort it.
- `FileTree.tsx:93-96`: each watch message re-reads every folder the tree has read and the diff (rows D01, D02), all at once.
- `Search.tsx:109`: each watch message runs the search again after 200 ms (row D09).

A turn that writes many files fires all three at the rate of the writes. Card 657 never sees it: its streaming turn is one `bash` whose result lands when the turn ends. This card makes the writes the load. In the Electron shell from source, on the deterministic driver: one window. Pane 1 is a session whose script is `WRITES` (default 100) short `bash` calls, each writing one file under the workspace and each a `ToolResult` about 200 ms after the last (`driver_params.script`, `[["bash", ["echo n > f<i>.txt"]], ...]`). Pane 1 has the editor open with the tree expanded over three folders, a file shown, and the search tab holding a query that matches the written files. Panes 2 to `PANES` (default 3) hold streaming turns as card 657 builds them, so the pool is not empty. In a further pane, a second session replies to a message and reads a file.

Measure with each request named:
- requests per second by route family (`/files`, `/diff`, `/file`, `/search`) while the writes run, and the total per write;
- the delay from the last write to the tree, the open file and the search results showing it;
- the time for the second pane's reply and a file read there to settle during the storm.

Assert: the tree, the file and the search show the final state within 2 s of the last write; the second pane's reply settles within 10 s and its file read within 5 s. Report the rate numbers either way, as the baseline that stages 4, 5 and 7 must not worsen. Verifiable property: the gate prints the requests per second by family and the requests per write, and exits 1 naming the pending requests if a bound is missed. If it passes today, it says so plainly and states the pane count at which it first fails (`PANES` raised until the pool of six is full).

It runs as `npm run gate:write-rate`, outside `gates:electron` until milestone 1, when it must pass and joins the chain.

## prerequisites

- 657 (its streaming-pane and editor drivers).
- 665.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole) and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md`.
- `web/app/editor/Centre.tsx` (`:690-960`), `FileTree.tsx`, `Search.tsx`; `web/vm/session_controller.ts` (`processEnvelope`, `:1745-1815`).
- `harness/shakeout/connection_budget.ts`, `harness/shakeout/lib/`; `harness/shakeout/editor_follow.ts` (a session writing while the editor is open).

## signal contract

### Emits

None new. Reads the editor and stream tags and the server's file tags.

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`; the workspace and the script are written by the gate.

## artifact contract

### Files created

- `harness/shakeout/write_rate.ts`.

### Files modified

- `package.json`: `gate:write-rate`.

### Content assertions

- The gate prints requests per second by route family and the requests per write.
- `npx eslint harness/shakeout/write_rate.ts` and `npx tsc -p harness --noEmit` exit 0.

### Command exit codes

- `npm run gate:write-rate` runs to a verdict: exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.

## observation contract

### UI driving steps

- Bind pane 1 to the writing session; open the editor (⌘⇧E), expand three folders, open a file, open the search tab (⌘⇧F) and type the query; start the turn from the input bar; in the last pane type a message and Enter, and open a file.

### Expected log substrings

- The gate's own lines: per family, requests per second, requests per write, the delay to the final state, the second pane's reply and read times.

### Expected runtime signals

- `STREAM_ATTACHED` per pane; `EDITOR_SEARCH_QUERIED`; the server's `FILES_LISTED`, `FILE_READ`, `FILES_SEARCHED` counts.

### Expected screenshot / visual state

- One screenshot of pane 1 after the last write: the tree, the file and the search results showing it.

## done criteria

The request rate the editor makes while a session writes is measured in the running app, with the pool partly full, and milestone 1 has the gate that must pass.

## notes

- The measured rates are baselines. Stage 5 may coalesce nothing by itself (the refactor preserves what the window does); the gate shows whether the window host's lack of a cap leaves the daemon able to answer.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the three triggers.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.

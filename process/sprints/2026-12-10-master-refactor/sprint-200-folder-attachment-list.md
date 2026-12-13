---
id: 200
card: window-editor W11
status: closed
pass_kind: functional
---

# Sprint 200 — a folder attached to a message carries its file list from the page

## scope

Cards window-editor W11 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Today the daemon lists an attached folder itself (`daemon/sessions/attachments.py`, `workspace_files`), with the second copy of the listing rule. After this card the page sends the listing as the attachment's `text`, as a line range already does, and the daemon lists nothing.

- The list is read when the message is sent, after the save that runs before a send, because the daemon reads it at that moment today. The chip in the draft stays as it is; a refused message restores the same chips. The code sits with the controller's Input (`web/controller/input/`), in a module of its own, and reads through `web/transport/`. `slash_commands.ts` and `input.ts` change only to call it.
- It asks the service host's `files/list`. A folder in a large workspace must list as it does today, when the walk looked only under that folder: if the whole-workspace walk can stop before reaching it, the route takes the folder as a query parameter and walks only that. The page keeps only paths under the folder whichever process answers.
- The text is today's, byte for byte: the head `(dir/, N files)` with its stopped-walk note, at most 200 paths, then the `(and N files more)` line. That rule moves to the page and leaves the daemon, with `ATTACH_FOLDER_LIST_MAX`. `.` stands for the workspace itself.
- The daemon still checks that the folder is inside the workspace and exists, with today's answers. It checks the given text against the room left in the message; past it, the model reads `(not inlined: a folder listing, past the 256 KB a message inlines; dir/; list it with your file tools)`. A folder sent with no `text`, by a client that is not the page or when the listing failed, goes by reference: `(not inlined: no listing was sent; dir/; list it with your file tools)`. The `text` rule in `resolve_attachments` admits folders and line ranges and no other kind.
- `daemon/workspace/listing.py` is not touched: its routes still use it until hosts and workspace H-9.

The failing tests land first: a spec in which a folder chip's sent attachment carries the listing, and the Python tests that send the list and get today's text. Gates, each alone after `npm run build`: `sent_message_chips`, `turn_attachments_signals`, `editor_context_menu`, `editor_drag_chips`, `editor_quick_open`, `workspace_files_signals`. Then `npx tsx harness/golden_master.ts --compare`, and `npm run test:file-parity` if the route gains a parameter.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- None. It touches no file that sprint 199 touches.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (its registry and sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (W11, section 1.1), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-hosts-workspace.md` (sections 1.3, 1.4, H-9), master ruling 24
- `daemon/sessions/attachments.py`, `daemon/workspace/listing.py`, `web/surface/input/input_draft.ts`, `web/surface/input/attachment_chips.ts`, `web/controller/input/input.ts`, `web/controller/input/slash_commands.ts`, `web/editor/QuickOpen.tsx`, `electron/service_host/listing.ts`, `tests/test_turn_attachments_*.py`
- `web/vocabulary/signals/versions/current.json`

## signal contract

### Emits

- `FILES_LISTED_ALL` (service host): now also once for each folder in a sent message, with its declared fields. It fires for quick open alone today.
- `TURN_SUBMITTED`, `TURN_ACCEPTED` (`attachments`, `by_reference`), `EDITOR_CHIP_ADDED`: unchanged.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary file is not modified. Its note on `FILES_LISTED_ALL` names quick open only; correcting it waits for the one vocabulary change of ruling 7 (hosts and workspace H-15). Record the gap in the report.
- `FILES_LISTED_ALL` precedes the `TURN_ACCEPTED` of the message that carries the folder.

## artifact contract

### Files created

- One module under `web/controller/input/` and its spec.

### Files modified

- `web/controller/input/input.ts` or `slash_commands.ts`, `daemon/sessions/attachments.py`, the attachment tests, `WORKING_AGREEMENT.md`; `electron/service_host/listing.ts` and `files.ts` only if the route takes a folder.

### Content assertions

- `git grep -nE 'workspace_files|ATTACH_FOLDER_LIST_MAX' -- daemon/sessions` prints nothing.
- The 200-path cap appears once in product code.

### Command exit codes

- The spec, the changed Python tests, the six gates, the golden master, `npm run typecheck`, `lint`, `cycles`, `signals`, the five checkers: 0.

## observation contract

### UI driving steps

- `editor_drag_chips`: drag a folder to the input bar and send. `editor_context_menu`: add a folder to the message and send.

### Expected runtime signals

- In that order, from the kept trace: `EDITOR_CHIP_ADDED` (folder), `TURN_SUBMITTED`, `FILES_LISTED_ALL` and `TURN_ACCEPTED` with `by_reference` 0. Report where `FILES_LISTED_ALL` falls against `TURN_SUBMITTED`.

### Expected record

- The `UserMessage` attachment reads `(src/lib/, 1 file)` and then `src/lib/menu.ts`, as both gates assert today.

### Expected screen

- The sent message's chip looks as it does today; `sent_message_chips` asserts it.

## done criteria

A folder attached to a message reaches the model with the same text as today, and the daemon no longer lists the folder itself.

## notes

Sending waits for the listing. Report how long that takes on this repository. If the listing fails, the message still goes, with the folder by reference.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] Emits names only tags in the vocabulary.
- [x] Every content assertion is a command or a grep.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. The page must send the list in the same commit that the daemon stops making it; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-folder-attachment-list -b card/folder-attachment-list modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/folder-attachment-list.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/folder-attachment-list/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. Merged `6567e33d` and `52a2c69b` (the list), `0fcebdfe` and `fc7bfdd9` (the order of sends). A folder attached to a message carries its file list from the page, read from the service host when the message is sent; the daemon lists nothing for a message. The model reads the same text, except that a folder named without a slash no longer lists same-named folders elsewhere in the workspace. A listing gives up after 8 s and the folder then goes by reference. Messages reach the daemon in the order they were sent. Signal review: `EDITOR_CHIP_ADDED`, `TURN_SUBMITTED`, `FILES_LISTED_ALL`, `TURN_ACCEPTED`, `TURN_ACK` in that order in the folder-drag gate, 77 ms from submit to ack. Recorded for hosts and workspace H-15: the note on `FILES_LISTED_ALL` still names quick open only. Six gates pass. Checks pass on the merged tree; golden master passes with its records unchanged.

## close

Closed 2026-12-13. Follow-up, merged `543aeae5` and `23a38302`: a message held behind another writes `TURN_SUBMITTED` when its own turn to go out comes, so rule T6 times the message and not the queue. Checks pass on the merged tree; golden master passes with its records unchanged.

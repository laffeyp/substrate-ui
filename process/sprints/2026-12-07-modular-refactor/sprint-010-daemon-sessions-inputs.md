---
id: 10
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 10 — `daemon/sessions/`: a turn's attachments and a Claude Code continuation

## scope

Move two more jobs of the session domain out of `server.py` into `daemon/sessions/`: reading a Claude Code transcript into a new session (`continuation`), and resolving a turn's attachments to text (`attachments`). Each name moves with its body and its comments; `server.py` imports back the names its own code uses. Then each module's interface names lose their leading underscore. The daemon behaves exactly as before. This is the last of three sprints for batch A5 of `process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r4.md`. The language flight does not move here: it moves with the language route, which alone uses it.

## prerequisites

- 9 (`daemon/sessions/` life, build, list and workspace)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`.

## the rules of a move

- A name moves with its body, its name, its docstring and its comments unchanged, in the order it had in `server.py`, with the comment block directly above it.
- A new module starts with the two header lines every Python file here has, then the one-line docstring this card gives it, then its imports (only what its own code uses), then the moved names.
- `App` stays in `server.py` for now. A module that names `App` imports it as `if TYPE_CHECKING: from server import App`, and nothing under `daemon/` imports `server.py` at run time.
- A call that `server.py` makes through a module today (`paths.sessions_base()`, `listing.workspace_files(...)`) stays a call through that module in the moved code, and the new module imports the module, not the name.
- Every other moved name `server.py` uses is imported by name. No re-export. A test that reached a moved name through `server` reaches it through its module.
- `continuation` and `attachments` import nothing from each other or from the other `daemon/sessions/` modules.
- A baselined function that moves (`scripts/complexity_baseline.json`: `_claude_code_continuation`, `_attachment_text`, `_resolve_attachments`) has its entry moved to its new path in the same commit, and no total rises.
- **Write no comments.** A moved name carries its own comments unchanged, and you add none. The only text you write in code is a new module's one-line docstring and a `# noqa:` code where a check requires one. Nothing in code says where code came from, what moved, which sprint, or what you changed: that goes in the commit message.

## the two commits, in this order

1. **`daemon/sessions/continuation.py`**, docstring `"""A new session that continues a Claude Code transcript: the transcript read into turns."""`: `_tool_result_text`, `_claude_code_continuation`. The `HOST, PORT` assignment and its comment sit directly above `_tool_result_text` in `server.py`, and they stay there. Tests: `test_continue_from_494.py`. Commit: `daemon/sessions/continuation.py: a Claude Code continuation, from server.py`.
2. **`daemon/sessions/attachments.py`**, docstring `"""A turn's attachments: each kind resolved to the text the model reads, or a reference line."""`: `ATTACHMENT_KINDS`, `ATTACH_FILE_INLINE_MAX`, `ATTACH_MESSAGE_INLINE_MAX`, `ATTACH_FOLDER_LIST_MAX`, `ATTACH_READ_MAX`, `ATTACH_FOLLOW`, `ATTACH_NOT_INLINED`, `ATTACH_NOT_FOUND`, `_image_format`, `_human_size`, `_line_count`, `_span_note`, `_slice_span`, `_attachment_text`, `_resolve_attachments`. Tests: `test_attachment_images_460.py`, `test_attachment_marks_452.py`, `test_daemon_descriptor_bound.py`, `test_turn_attachments_388.py`, `test_turn_attachments_446.py`, `test_turn_attachments_453.py`. Commit: `daemon/sessions/attachments.py: a turn's attachments, from server.py`.

## the renames, after the two moves

One commit per module, in this order, renaming its interface names everywhere they appear: definitions, calls, imports, the strings that name them, the baselines, and any comment or docstring that names the old name. Whole word, in every tracked file except under `process/`, `runs/` and `_deprecated/`. Before each rename, check that the new name does not already occur as a whole word in a file the rename touches; if it does, stop and report it. A test that pins a renamed function in `SERVER_FAULTED.where` changes with it.

In the same commit, a comment that names `server.py` beside one of the module's names, renamed or not, names the module instead: `(server.py \`_resolve_attachments\`)` in `web/app/state/input_bar.ts` becomes `(daemon/sessions/attachments.py \`resolve_attachments\`)`, and `server.py \`_attachment_text\`` in `web/app/editor/chips.ts`, `web/reveal/__tests__/attachments.spec.ts` and `web/reveal/transcript/attachments.ts` becomes `daemon/sessions/attachments.py \`_attachment_text\``. Change only the path and the name. Commit message: `<module path>: interface names without the underscore`.

| Module | Old name | New name |
|---|---|---|
| `daemon/sessions/continuation.py` | `_claude_code_continuation` | `claude_code_continuation` |
| `daemon/sessions/attachments.py` | `_resolve_attachments` | `resolve_attachments` |

A name only its own module and tests use (`_tool_result_text`, `_image_format`, `_human_size`, `_line_count`, `_span_note`, `_slice_span`, `_attachment_text`) keeps its underscore. The `ATTACH_*` constants and `ATTACHMENT_KINDS` have none.

These test lists come from a search for each name and for the turn routes that reach the attachments. Another test that reaches a moved name through `server` fails when the name leaves; fix it in the commit that moves the name. If a moved name uses a `server.py` name that is neither in this card's groups nor in a `daemon` module, stop and report it.

## signal contract

### Emits

- none new. A turn with attachments writes the same tags with the same payloads.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- No moved name changes its name in its move commit, and `server.py` holds no copy of one.

## artifact contract

### Files created

- `daemon/sessions/continuation.py`, `daemon/sessions/attachments.py`

### Files modified

- `server.py`, the test files named above, `scripts/complexity_baseline.json`, and the four TypeScript files whose comments name `server.py`

### Content assertions

- `grep -cE '^(ATTACH|def (_?claude_code_continuation|_?tool_result_text|_?attachment_text|_?resolve_attachments)\b)' server.py` prints 0.
- For each old name in the renames table, `git grep -wn '<old name>' -- ':(exclude)process' ':(exclude)runs' ':(exclude)_deprecated' ':(exclude)web/vm/signals' ':(exclude)BLACKBOARD.md' ':(exclude)KIT_DIARY.md' ':(exclude)WORKING_AGREEMENT.md'` prints nothing. The signal vocabulary's versions and the three records keep the names they were written with; the Supervisor updates `WORKING_AGREEMENT.md`.
- `git grep -nE 'server\.py.{0,3}\`_?(attachment_text|resolve_attachments|claude_code_continuation)' -- web electron harness` prints nothing.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line, the count to match at the end.
- `uv run --project ../substrate ruff check .` and `uv run --project ../substrate ruff format --check .` return 0.
- `uv run --project ../substrate mypy server.py daemon` returns 0.
- `uv run --project ../substrate lint-imports` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` and `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- In the rename commit for `attachments`, `npm run build` returns 0 (it touches TypeScript comments).
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not. Each drives the moved attachment code; no gate sends a continuation, which `test_continue_from_494.py` covers.

### UI driving steps

- `turn_attachments_signals.ts` sends turns with each attachment kind; `editor_chips.ts`, `editor_drag_chips.ts`, `editor_selection_chips.ts` and `editor_context_menu.ts` attach files, folders and selections from the editor and send them.

### Expected log substrings

- each gate's pass line (`<gate>: ok`), and exit 0.

### Expected runtime signals

- the tags `turn_attachments_signals` checks today, unchanged.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The two modules hold their names, `server.py` imports back what it uses, every call through a module stays one, the interface names have no underscore, the comments that named `server.py` for these names name the module, every command above returns its expected code, and the four commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`): every commit goes to GitHub as it is made. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit, never a rewrite of a pushed one.
- A local variable or import that would shadow a new module or a new name is renamed or aliased in the commit that needs it, and named in your report.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; any local you renamed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: 17 names in two modules, about 390 lines, two moves and two renames.
- [x] `context_files` covers what the builder needs; the TypeScript edits are comment paths only.
- [x] Signal contract's `Emits` names no tag; the vocabulary is unchanged.
- [x] Artifact contract is gradable: a grep on `server.py`, a `git grep` per old name and one for `server.py` paths, runnable commands.
- [x] Observation contract present: the five attachment gates, run by the Supervisor.
- [ ] Sprint sweet spot: each commit touches `server.py`, one new module and its tests, more than two files. Logged as a hard rule 6 bypass in the hand-author log when the sprint closes, as for sprints 3 to 9.

---
id: 729
status: pending
phase: 0
pass_kind: functional
---

# Sprint 729 — a check that a commit changed comments and no code

## scope

Author `scripts/check_code_unchanged.py`. Run from the repository root as `uv run --project ../substrate python scripts/check_code_unchanged.py <base>`, it compares every `.py`, `.ts` and `.tsx` file that differs between the git revision `<base>` and the working tree, and exits 0 only when no file's code changed: only comments and docstrings. The modular refactor rewrites every large file's comments before any code moves, and this script is the proof each such commit is checked by.

## prerequisites

- none

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card

Nothing else is needed. Read no planning document, no BLACKBOARD and no other card.

## where to work

The repository is the worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, on branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. Work only in this worktree.

## what the script does

1. Takes one argument, `<base>`, a git revision. With no argument, or a revision git does not know, it prints the reason and exits 2.
2. Lists the files that differ from `<base>`, in the working tree: `git diff --name-status <base>` (which includes uncommitted changes). It keeps files whose names end in `.py`, `.ts` or `.tsx`.
3. A kept file that is added, deleted or renamed (status `A`, `D`, `R`) fails: a comment-only change adds, deletes and renames no file. Print `added`, `deleted` or `renamed` and the path.
4. A modified `.py` file: parse the base text (`git show <base>:<path>`) and the working text with `ast.parse`. From the module and from the body of every `ClassDef`, `FunctionDef` and `AsyncFunctionDef`, remove the docstring: the first statement, when it is an `ast.Expr` whose value is an `ast.Constant` holding a `str`. A body left empty becomes `[ast.Pass()]`. Compare `ast.dump()` of the two trees (its default leaves out line numbers). A file that does not parse fails, with the parse error.
5. Modified `.ts` and `.tsx` files: compare `ts.transpileModule(text, { fileName, compilerOptions: { removeComments: true, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText` for the base text and the working text. Run one `node` process for all of them: pass the pairs as JSON on stdin, and have it print the paths whose outputs differ. `require("typescript")` resolves from the repository's `node_modules` when `node` runs with the repository root as its working directory.
6. Exit 0 and print `code unchanged in <n> file(s)` when every kept file matches. Otherwise exit 1 and print one line per failing path, with the reason.

## conventions

- The file starts with these two lines:
  `# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`
  `# Copyright (C) 2026 Peter Laffey`
- A module docstring states what the script checks and how to run it, in the present tense. No sprint numbers, dates or history in any comment.
- Every function has McCabe complexity 10 or less (`scripts/check_complexity.py` enforces it). Use `subprocess.run` with an argument list, never a shell string.

## signal contract

### Emits

- none: the script is a development tool and writes no trace.

### Consumes

- `git` and `node` on `PATH`; `typescript` in `node_modules`.

### Invariants

- The signal vocabulary is not modified.
- No file but `scripts/check_code_unchanged.py` is created or modified.

## artifact contract

### Files created

- `scripts/check_code_unchanged.py`

### Files modified

- none

### Content assertions

- The file's first two lines are the SPDX and copyright lines above.
- It defines `main()` and calls it under `if __name__ == "__main__":`.
- It contains `removeComments` and `ast.dump`.

### Command exit codes

Run each from the repository root and report its exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check scripts/check_code_unchanged.py` returns 0.
- `uv run --project ../substrate ruff format --check scripts/check_code_unchanged.py` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` returns 0.
- `uv run --project ../substrate python scripts/check_dead_code.py` returns 0.
- `uv run --project ../substrate python scripts/check_code_unchanged.py HEAD` returns 0 with the script committed and nothing else changed.
- `uv run --project ../substrate python scripts/check_code_unchanged.py` (no argument) returns 2.
- `uv run --project ../substrate python scripts/check_code_unchanged.py no-such-revision` returns 2.

## observation contract

Each plant starts from a clean tree, and `git checkout -- <files>` restores the files after it.

1. Comments only. Add a `#` comment line inside a function in `server.py`, change the text of one docstring in `server.py`, add a `//` comment line in `web/vm/session_controller.ts`, and change the text of one `{/* … */}` comment in a `.tsx` file under `web/app/`. The script with `HEAD` returns 0 and prints `code unchanged in 3 file(s)`.
2. Code in TypeScript. Change one string literal in `web/vm/session_controller.ts`. The script returns 1 and names that file.
3. Code in Python. Change one number literal in `server.py`. The script returns 1 and names that file.
4. A docstring turned into code. In `server.py`, move one function's docstring below its first statement. The script returns 1.

## done criteria

`scripts/check_code_unchanged.py` passes every command above, the four plants give the exit codes above, and the script is committed on `modular-refactor` with the message `scripts/check_code_unchanged.py: proves a change touched comments and no code`.

## notes

- You are the builder. The Supervisor grades your work, records it, and pushes. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file. Do not push.
- Commit with `git add scripts/check_code_unchanged.py && git commit -m "<the message above>"`. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line in the message.
- Your final message is your report: the scope in one line; the file created; each command above with its exit code and output tail; each plant with its exit code and the line the script printed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one script, one property (exit 0 only when no code changed).
- [x] `context_files` covers everything the builder needs: this card states the behaviour, the conventions and the checks.
- [x] Signal contract emits no tag.
- [x] Artifact contract is gradable: the content assertions grep in seconds, and every command is runnable.
- [x] Observation contract present: four plants with expected exit codes.
- [x] One file, one concept.

---
id: 4
card: test harness 1 T22
status: closed
pass_kind: tooling
---

# Sprint 4 — the size, name and private-import checkers

## scope

Three checkers the master plan grades every later card with, one path each, in `scripts/`:

- `check_file_size.py`: no source file over 500 lines, counting each line as `max(1, ceil(columns / 100))` lines (master plan section 1).
- `check_names.py`: no declared name holds an abbreviation (master plan principle 6: full words).
- `check_private_imports.py`: no Python module imports a name starting `_` from another module (master plan ruling 11).

Each runs over both repositories, `substrate-ui` and the sibling `../substrate`, listing files with `git ls-files`, never by walking folders. Each holds today's findings in a baseline under `scripts/baselines/` and fails only on a finding the baseline does not hold, or on a file whose count grew. Each skips the generated and frozen files of master rulings 15 and 20: `*.gen.ts`, `signals_gen.py`, `harness/library/product_imports.json`, and everything under `harness/fixtures/code/`. This is card T22 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `scripts/check_complexity.py`, all of it (an existing checker with a baseline, for its shape)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The sibling repository is `../substrate` (read only in this sprint). The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit.

## the files each checker reads

Python and TypeScript sources: `git ls-files '*.py' '*.ts' '*.tsx'` in `substrate-ui/`, each prefixed `substrate-ui/`, and the same in `../substrate`, each prefixed `substrate/`. Skip: `*.gen.ts`, `signals_gen.py`, `harness/library/product_imports.json`, `harness/fixtures/code/`, `_deprecated/`, `node_modules/`. Put this listing in one module, `scripts/source_files.py`, which the three import.

## the commits, in this order

1. **`scripts/source_files.py`.** `source_files() -> list[Path]`, as above. Commit: `scripts/source_files.py: the source files of both repositories, from git`.
2. **`scripts/check_file_size.py` and `scripts/baselines/file_size.json`.** For each file, its size at 100 columns. The baseline maps each file over 500 to its size today. It fails when a file not in the baseline is over 500, or a file in it grew. `--update` rewrites the baseline, and is used only in this commit. Commit: `scripts/check_file_size.py: no file over 500 lines at 100 columns; today's held`.
3. **`scripts/check_names.py`, `scripts/abbreviations.json` and `scripts/baselines/names.json`.** `abbreviations.json` is a sorted list of the short forms the project bars: `arg`, `args`, `btn`, `buf`, `cb`, `cfg`, `cmd`, `ctx`, `cur`, `doc`, `el`, `env`, `err`, `evt`, `fn`, `h`, `idx`, `len`, `msg`, `num`, `obj`, `opts`, `params`, `pkg`, `prev`, `ptr`, `ref`, `req`, `res`, `ret`, `snap`, `src`, `str`, `tmp`, `val`, `var`, `w`. A declared name is split into words at `_` and at a lower-to-upper case change; it is a finding when one of its words is in the list. Declared names: in Python, from `ast`, every function, class, argument, assignment target and import alias; in TypeScript, by regex, every `const`, `let`, `var`, `function`, `class`, `interface`, `type` and `enum` name. The baseline maps each file to its findings' count today; it fails when a file not in the baseline has one, or a file's count grew. Commit: `scripts/check_names.py: no declared name holds an abbreviation; today's held`.
4. **`scripts/check_private_imports.py` and `scripts/baselines/private_imports.json`.** Python only, from `ast`: a finding is `from <module> import <name>` where `<name>` starts with one `_` (not a dunder), or `import <module>` followed by `<module>._<name>`. The baseline maps each file to its count today; growth fails. Commit: `scripts/check_private_imports.py: no module imports another's private name; today's held`.

## the rules

- Python 3.12, standard library only. Each file has its two SPDX lines and a one-line module docstring. Write no other comments.
- Lines under 100 columns; `uv run --project ../substrate ruff check scripts` and `ruff format --check scripts` pass.
- The checkers do not yet run in the commit hook or CI; a later card wires them.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none. Tooling; no vocabulary tag.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created

- `scripts/source_files.py`, `scripts/check_file_size.py`, `scripts/check_names.py`, `scripts/check_private_imports.py`, `scripts/abbreviations.json`
- `scripts/baselines/file_size.json`, `scripts/baselines/names.json`, `scripts/baselines/private_imports.json`

### Content assertions

- `source_files.py` calls `git ls-files` for both repositories, and no checker lists files any other way.
- None of the three checkers reads a file under `harness/fixtures/code/` or a `*.gen.ts`.

### Command exit codes

Run from `substrate-ui/`. Each planted file is made, checked, and removed uncommitted.

| Command | Exit | Output |
|---|---|---|
| `python3 scripts/check_file_size.py` | 0 | the count of files over 500 held in the baseline |
| `python3 scripts/check_names.py` | 0 | the count of findings held |
| `python3 scripts/check_private_imports.py` | 0 | the count of findings held |
| a planted, git-added `scripts/zz_planted.py` of 501 lines, then `check_file_size.py` | 1 | names the file |
| a planted, git-added `scripts/zz_planted.py` holding `idx = 1`, then `check_names.py` | 1 | names the file and `idx` |
| a planted, git-added `scripts/zz_planted.py` holding `from substrate.kernel.event import _x`, then `check_private_imports.py` | 1 | names the file |
| `uv run --project ../substrate ruff check scripts`; `ruff format --check scripts` | 0 | |

## signal report

In your final message: each commit's hash; each command's exit code and output; each baseline's size (files and findings); the ten largest files by size at 100 columns.

## close

Closed 2026-12-10 by the supervisor. Commits `c0b2b05c`, `8b8705f6`, `4de646be`, `b1c67238`. Re-run by the supervisor: the three checkers exit 0 (54 files over 500; 2,700 names in 733 files; 198 private imports in 107 files), and each fails on its planted file. Accepted beyond the card: `source_files.py` holds `skipped()` and `absolute()` and prints its listing when run; a name starting `__` is not counted private; an `import` counts by its alias only. One fault, the card's: its skip list left out `runs/`, `process/` and `docs/`, which the master plan's inventory excludes, so 26 tracked files there are inside the scope and the baselines. Sprint 5 removes them. Signal contract: no tag, as declared. Builder: Sonnet, default effort; 74,765 tokens; 184 s.

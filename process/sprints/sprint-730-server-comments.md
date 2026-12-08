---
id: 730
status: pending
phase: 1
pass_kind: docs
---

# Sprint 730 — `server.py`'s comments state what the code does

## scope

Rewrite the comments and docstrings of `server.py` so each states what the code beside it does, in the present tense, and changes no code. The work is done one region per commit; the Supervisor tells you which region is yours. `scripts/check_code_unchanged.py` proves each commit changed no code.

## prerequisites

- 729 (`scripts/check_code_unchanged.py`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `/Users/peterlaffey/.claude/skills/dellm/SKILL.md`, the writing passes every comment gets
- `server.py`, your region of it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`.

## the regions

Each region runs from its first line up to the line before the next region's first line. A region's comments include the comment block and decorators directly above its first definition.

| Region | First line |
|---|---|
| R1 | line 1 |
| R2 | `def _tools_for_manifest(` |
| R3 | `def _git_out(` |
| R4 | the comment block above `ATTACHMENT_KINDS = (` |
| R5 | `class Handler(BaseHTTPRequestHandler):` |
| R6 | `    def _session_tasks(self, session_id: str) -> None:` |
| R7 | the comment block above `OPEN_FILE_LIMIT_CAP = 10240`, to the end of the file |

## the rule for a comment

A comment or docstring states what the code beside it does, or a constraint the code cannot show: a platform's behaviour, a measured bound and what it measures, an order that must hold, the reason a simpler-looking choice fails. It is written in the present tense, in plain words.

- **Remove history.** Sprint, card, stage, round and wave numbers; dates; audit finding ids (`lens audit F318`); who decided something; what the code used to do, and words that point at it ("no longer", "until then", "was", "now"). When a historical comment carries a constraint, keep the constraint and drop the history.
- **Remove narration of the obvious.** A comment that says in words what the next line says in code goes.
- **Keep the facts.** A number that bounds something stays, with what it measures. A reason that stops a reader from "simplifying" the code stays.
- **Short.** A comment is as long as the fact it states, and most are one line. A docstring is one sentence on what the function does or returns, plus one line for each argument whose meaning its name does not give. A measured number keeps the number and what it measures, in one sentence, without the story of how it was measured. A design explanation stays only where the code would be "simplified" wrongly without it, and then in two or three lines.
- **Lines of 100 characters at most** in every comment you write or change: rewrap a sentence you shorten or join.
- **Plain words.** Apply the passes of `/Users/peterlaffey/.claude/skills/dellm/SKILL.md` to every comment and docstring you write: no inflated words (its list), no stock phrases, concrete nouns, active verbs, the actor named.
- **Docstrings.** A function's docstring says what it does or returns, and the meaning of any argument its name does not make plain. The module docstring states what the daemon serves and how it is run.
- **Keep byte for byte:** the first three lines (the shebang, the SPDX line, the copyright line); every `# noqa: …` and `# type: ignore[…]` directive's codes (ruff and mypy read them). A reason written after the codes, such as `# noqa: BLE001 — the sweep must not raise`, is prose: it follows this rule and the 100-character line.
- **Change no code.** Not a name, not a string, not a statement. If a comment is wrong about the code, fix the comment to match the code, never the code to match the comment.

Before and after, as an example of the rule (not from this file):

```python
# Sprint 674: the daemon accepts every connection a host opens at once. socketserver's
# backlog was 5 until then, and the prototype of card 661 saw 30 of 50 connects refused.
request_queue_size = socket.SOMAXCONN
```

```python
# A host opens many connections at once; a backlog below the burst refuses the surplus.
request_queue_size = socket.SOMAXCONN
```

## signal contract

### Emits

- none: comments only.

### Consumes

- `server.py`

### Invariants

- No code changes: `scripts/check_code_unchanged.py HEAD` exits 0 before each commit.
- No file but `server.py` changes.
- Every `# noqa:` and `# type: ignore[` directive that was in your region is still there: the count of each is the same before and after.

## artifact contract

### Files created

- none

### Files modified

- `server.py`, your region only

### Content assertions

- `grep -ciE '(sprint|card|stage|round|wave) [0-9]|20[0-9]{2}-[0-9]{2}-[0-9]{2}|lens audit|BLACKBOARD'` (case-insensitive) over your region finds 0 lines.
- `grep -c '# noqa:' server.py` and `grep -c '# type: ignore\[' server.py` print the same counts as before your edit.

### Command exit codes

Run from the repository root, and report each exit code with the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate python scripts/check_code_unchanged.py HEAD` returns 0 and prints `code unchanged in 1 file(s)`, before you commit.
- `uv run --project ../substrate ruff check server.py` returns 0.
- `uv run --project ../substrate ruff format --check server.py` returns 0.
- `uv run --project ../substrate mypy server.py` returns 0.

## observation contract

- The count of comment lines in your region, before and after, with the count of lines that matched the history pattern above, before and after.
- The longest comment or docstring in your region, in lines, before and after.

## done criteria

Your region's comments follow the rule, every command above returns its expected code, and the region is committed with the message `server.py comments, R<n>: state what the code does`.

## notes

- You are the builder. The Supervisor grades your work, records it, and pushes. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file. Do not push.
- Commit with `git add server.py && git commit -m "<the message above>"`. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line.
- Read your region in full before you change it, and read the code each comment sits beside: a comment is rewritten from what the code does, not from what the old comment says.
- Your final message is your report: the region; the counts in the observation contract; each command with its exit code and output tail; and any comment you could not rewrite without knowing more, with its line.

## self-review checklist

- [x] Scope is concrete and bounded: one region of one file per commit, comments only.
- [x] `context_files` covers what the builder needs.
- [x] Signal contract emits no tag.
- [x] Artifact contract is gradable by grep and by the four commands.
- [x] Observation contract: the before and after counts.
- [x] One file, one concept.

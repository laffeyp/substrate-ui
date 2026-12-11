# DISPOSITION — seam gaps into the agent library

*2026-12-10. Gaps from the seam review: paths other layer plans send into `substrate/agents/` that
the agent-library plan did not name. Only `layers/PLAN-2026-12-10-master-refactor-agent-library.md`
was edited (section 1 target table and closing paragraph; section 5 needs). `src/substrate/agents/`
does not exist today (`ls` fails), so every row is a planned home.*

| # | Gap | Found (path:line) | Disposition |
|---|---|---|---|
| 1 | `agents/patterns/best_of_n/__init__.py` | building-blocks plan:244 maps `topologies/best_of_n/__init__.py` (272 lines) here; imports `ModelUsage`, kernel, `views`, `joins` only (`best_of_n/__init__.py:31-43`) | Added target row; E4's deletion of `:60-92` noted |
| 2 | `agents/patterns/best_of_n/contracts.py` | building-blocks plan:245; `contracts.py` (64 lines) imports msgspec only (`:15`); ruling 1 gives best_of_n its own `Verdict` | Added target row |
| 3 | `agents/patterns/code_review.py` | building-blocks plan:247; `code_review/__init__.py` (234 lines) imports `models`, kernel, `termination`, `views`, `predicates`, `joins` (`:24-41`); `records/` beside it is example data, not pattern code | Added target row, records excluded |
| 4 | `agents/patterns/coding_flow/__init__.py` | building-blocks plan:248; imports `kernel.errors.on_failure` (`coding_flow/__init__.py:40`, moved by B3) and `best_of_n` (`:52-53`) | Added target row; B3 named as a prerequisite |
| 5 | `agents/patterns/coding_flow/gate.py` | building-blocks plan:249; `gate.py:135` imports `cli.interpreter`, which check 1 forbids; E2 removes it | Added target row; E2 named as prerequisite in section 5 |
| 6 | `agents/patterns/coding_flow/task.py` | building-blocks plan:250; imports msgspec only (`task.py:15`; `:53-54, 104, 148` are inside task text strings) | Added target row |
| 7 | `agents/testing.py` | substrate-tests part 2:120, 122, 124, 128, 231, 251 say `testing.py`; the same plan's target (:20-21) and F1 (:260) say `testing/` | Reconciled to one shape: package `agents/testing/` with `__init__.py` re-exports. Added `testing/__init__.py` row; the plan text states that part 2's `testing.py` references mean the package. Part 2 itself not edited (out of scope) |
| 8 | `agents/testing/responders.py` | part 2:20; sources `tests/support/plain_respond_to.py` (25 lines) and `async_respond_to.py` (49), both importing `substrate.models` and the test copy of `joined_prompt` (`:11-12`, `:19-20`) | Added target row; `joined_prompt` taken from `model_call` |
| 9 | `agents/testing/tool_arguments.py` | part 2:21, :128; source `tests/support/tool_bytes.py:36-81, 123-137`, imports `substrate.tools.tools` (`:23`) | Added target row |
| 10 | E5 as the card that fills `patterns/` | building-blocks plan:474 (E5, stage 4, after A2) | Named in the section 1 closing paragraph and in section 5 needs, with F1 for `testing/` |

Added: 10 target rows (the nine named paths plus `patterns/__init__.py`, which the package needs),
one shape reconciliation, one card citation. Rejected: 0. Module count in the plan moves from 26
to 36. Left for the owning plans: substrate tests part 2 still writes `substrate/agents/testing.py`
in its mapping rows and check 2 (:231).

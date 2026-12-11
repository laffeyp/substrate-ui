# REVIEW — agent library plan (layer 2)

*2026-12-10. Adversarial review of `PLAN-2026-12-10-master-refactor-agent-library.md` (AL) against `PLAN-2026-12-10-master-refactor.md` (M) and the code under `substrate/src/substrate/`.*

## Verdict

Not ready. The defect cards are mostly accurate, and the module cut is by owned state and hidden decision, not by job. But the plan contradicts master ruling 3 and the building-blocks plan on `token_count` while claiming no ruling covers it; it misreads ruling 4 as silent on the MCP split; it schedules four cards that need `orchestration/` a stage before orchestration exists; its A7 caller list names 5 of about 37 files; and two renames in its own target table have no card or check.

## Findings

**1. Ruling 3 is contradicted, and the plan says no ruling exists. CONFIRMED.**
Claim: "No ruling covers it; A9 resolves it by injection" (AL:303-307). Evidence: M:80 says "Token counting is a model concern, `CLAUDE_FACTOR` included, so `token_count` goes to the agent library. That removes `inspect_record`'s upward import (`substrate_tools.py:359`)." The building-blocks plan, card B6 (building-blocks:126, 224, 403), moves `language/token_count.py` and `tokenizers/` "to the modules the agent-library plan names". AL section 1 (AL:42-69) names no such module. Result: B6 has no destination, and A9 adds an injected `count_tokens` parameter that the ruling made unnecessary. Fix: add `agents/token_count.py` (noun: a prompt's token count; decision: the per-model factor, `token_count.py:27`) and drop A9's injection, or amend M ruling 3 under principle 8.

**2. Ruling 4 does cover the MCP split. CONFIRMED.**
Claim: "the ruling's wording does not cover the split" (AL:313-315). Evidence: M:81, "The MCP server name leaves the stream module for orchestration." The plan's A5 agrees with the ruling; its contradiction 3 is false and should be struck.

**3. Cards need `orchestration/` in stage 4; it is created in stage 5. CONFIRMED (plan text).**
A5 moves the MCP names to "orchestration's MCP channel module" (AL:146-149). A7/A17 move `_SUBSTRATE_LAUNCH_VARS` (`tools.py:691-695`) to orchestration (AL:291-293). A18 puts orchestration's tool names "with orchestration's tools" (AL:231). A24 moves six tools to `orchestration/tools/` (AL:265). M:138 puts "A1–A21" in stage 4; M:139 creates orchestration in stage 5. AL:298-299 says only "A24 with or after the card that creates `orchestration/tools/`" and is silent on A5, A7 and A18. Either these cards wait for stage 5, or AL must say where the names live in between. `substrate.agents` cannot import upward to hold them.

**4. A22–A25 are not in the master schedule. CONFIRMED.**
M:138 lists "A1–A21". AL defines A1–A25 (AL:127-276). A22 (inspect_record paging), A23 (agency to research), A24, A25 (old packages deleted) have no stage. A25 deletes `substrate/models/` and `substrate/tools/`, which M's stage 5 (session split) still needs re-pointed.

**5. A7's caller list is 5 of about 37 files. CONFIRMED.**
Claim: callers are `tool_loop/__init__.py`, `test_reference.py`, `test_tool_loop_topology.py`, `test_tool_progress.py`, `_sandbox.py` (AL:157-159). Evidence: `grep full_suite|FULL_SUITE` finds also `session/config.py`, `session/registry.py`, `session/runs/build.py`, `session/runs/review.py`, `substrate-ui/daemon/sessions/build.py`, `substrate-ui/substrate_boundary.py`, two substrate-ui tests, `tests/substrate_ui_boundary_names.py`, `tools/__init__.py`, and about twenty tests under `tests/session/` and `tests/topologies/tool_loop/`. Making `root` required breaks every production caller in `session/`; the card is a cross-layer rewrite, not a library edit, and its gates (A6's) miss the session tests.

**6. Two target names have no rename card and no check. CONFIRMED.**
AL:46 names `IntrospectionUnavailable` and `ContextLengthUnknown`. The code has `DriverIntrospectionUnavailable` (`models.py:67`) and `ContextTokensUnknown` (`models.py:77`). A13 renames only `DriverMetadata` (AL:194); A18's list (AL:232-235) omits both; check 6 (AL:114) does not grep `Driver[A-Z]` or `ContextTokens`. "Driver" is orchestration's word (ruling 4), so a leftover `Driver*` in the library is exactly what check 3 should catch and does not.

**7. Ruling 9's read-first instruction is followed, and the risk is smaller than stated. CONFIRMED.**
AL:308-312 fears a kernel Event kind embeds `ModelUsage`. `grep ModelUsage kernel/` finds it only in `event.py:427-470` (its own definition and `ModelResponse.usage`) and `protocols.py:20, 50-65`. No kernel Event kind carries it. 61 non-kernel, non-model references import it and follow A1. AL should state this and size A1 by those importers, not by a hypothetical kernel kind change.

**8. A15 is correct. CONFIRMED.**
`rate_limit.py:56` `max_retries: int = 10`; `models.py:328` `max_retries: int = 3`; `models.py:525-544` wraps `httpx.HTTPError` in `RuntimeError`; `rate_limit.py:168-181` typed branch then string match. Up to 30 calls per limited request holds. Not checked: whether `OllamaQuota` overrides the 10.

**9. A19, A20, A21, A22 are correct. CONFIRMED.**
`tools.py:464` calls `_read_image(root, ReadImage(tmp))` with no ctx; `:412-416` raises without one. `tool_loop/__init__.py:242-244` yields `FinalAnswer(_answer_text(results))` with no responder call. `:414, 510` compare `Path(...).name`. `substrate_tools.py:485` returns `{"ok": False}`; cursor payload `:593-600` and decode `:487-492` omit `time_range`, which `_filter_events` reads at `:433-450`.

**10. A13's `getattr` claim is half wrong. CONFIRMED.**
AL:194-195 says `getattr(self, "_model", ...)` at `:236, 1054` "reads a field neither class has". `:236` is `DeterministicResponder`; `:1054` is inside `CliResponder` (769-1060). `OllamaResponder` sets `self._model` (`models.py:334`), so the claim holds only if `CliResponder` lacks `_model`; not verified. If `CliResponder` sets `_model`, the rewrite to `type(self).__name__` changes recorded `ModelUsage.model` and breaks replay byte-identity. Card must check before rewriting.

**11. `_extract_application_name` placed by vocabulary of the caller. CONFIRMED (code), placement judgement.**
AL:95 puts it in `substrate.record` as "a projection of a record". The function reads `RunStarted.payload.name` (`substrate_tools.py:410-425`); "application" is orchestration's noun (M:79). As a block it should be named for what it reads (the run's name), e.g. `run_name`. Also `record.py` is 1,024 lines today; adding to it is legal only if the building-blocks split lands first, which AL's needs list (AL:283-284) does not order.

**12. Module cut. CONFIRMED against the table, INFERRED on sizes.**
Ten modules checked (`model_call`, `model_capabilities`, `rate_limit`, `ollama/connection`, `ollama/introspection`, `command_line/stream_parsers`, `tools/tool_names`, `tools/background_tasks`, `tools/record_tools`, `tool_loop/runner`). Each names a decision and owned state. Shallow: `tools/tool_names.py` (~40 lines, no decision beyond "the strings", AL:58) and `provider_errors.py` (~30, one class, AL:50); principle 3 (M:22) says a module with neither merges into its caller. `tool_names` should merge into `tools/tool.py`; `ProviderStatusError` into `rate_limit.py` or `model_call.py`. `tools/record_tools.py` at ~430 (AL:64) sits close to the 500 cap with A22 adding code. All names are full words.

**13. Patterns get no module. INFERRED.**
Ruling 1 (M:78) sends `best_of_n`, `code_review`, `coding_flow` to `agents/patterns/`. AL:71-72 says no file in this part feeds it and lists no target. If no other plan owns `agents/patterns/`, the folder has no owner of its contract or checks. Not checked in other layer plans.

## What was not read

Read in full: M and AL. Not read: the two SYNTHESIS files, the other layer plans except grep hits in the building-blocks plan, and all 12 scope files in full (read by targeted `sed`/`grep` only, about 20 claims checked). Not verified: A12's `_chat` caller list (the grep was ambiguous with `astream_chat`), A16's timeout claim beyond the `ensure_future` at `models.py:942`, A17's line numbers, `OllamaQuota` defaults, and whether `CliResponder` sets `_model`.

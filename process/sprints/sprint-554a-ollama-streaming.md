# Sprint 554a — OllamaResponder's streaming read

```yaml
---
id: 554a
status: closed
status_note: 2026-11-30. OllamaResponder gains `thinking` (read of `_think`), `astream_chat` (NDJSON over /api/chat with stream:true, geometric retry that never replays after the first yield), `streamed_reply` (assembles through the existing `_content`/`_usage`), and the two stale comments that called thinking a hidden-budget bug are corrected. Graded by Supervisor re-run: ruff check 0, ruff format --check 0, mypy --strict 0, pytest tests/test_ollama_astream.py 3 passed; full kernel suite 1995 passed / 14 skipped / 0 failed. Built by glm-5.3:cloud; the Supervisor wrote the test file after two dispatches ran out of budget reading, and re-ran every command rather than trusting the report.
phase: thinking-output
pass_kind: functional
depends_on: [553]
plan: process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md
supersedes_part_of: 554
---
```

## scope

One file in the kernel, `../substrate/src/substrate/adapters/models.py`: `OllamaResponder` gains a public read-only `thinking` property, an async NDJSON stream over `/api/chat` with `stream: true` (`astream_chat`), and `streamed_reply(content, final_line)` which assembles a `ModelResponse` through the existing `_content` and `_usage`. The two stale comments that claim thinking is a hidden-budget bug are corrected. Nothing else changes; no session code, no vocabulary, no generated files. A small test file covers the two pure members.

## prerequisites

- 553 (`/think` writes `driver_params.think`).

## context_files

- `../substrate/src/substrate/adapters/models.py` — `OllamaResponder` (class at ~297): `__init__` sets `self._think`; the class docstring's `think=` bullet at ~283; `_request` at ~358 with the inline `"think"` comment at ~376; `_content` at ~387; `_usage` at ~402; `_chat` at ~424 and `_achat` at ~467 (the geometric-retry shape to copy).
- `process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md` §2.3, §5.

## signal contract

### Emits

No new signal. This sprint adds a transport read path only; no envelope is written.

### Invariants

- `OllamaResponder` still does NOT satisfy `StreamingResponder`: it gains no `stream_format`, no `system_channel` property beyond the attribute it already has, no `astream`. `_streams(driver)` in the session must still return False for it.
- `_request`'s non-streaming behaviour is unchanged: with no argument, `payload["stream"]` is still `False`.
- `streamed_reply` reuses `_content` (so `done_reason == "length"` still raises the same RuntimeError) and `_usage` (so the token and latency fields are the provider's own).
- Retry: `astream_chat` retries with the same 1s/2s/4s backoff and the same `RuntimeError("OllamaResponder(<model>) failed after N attempts: ...")` text as `_achat`, but only while nothing has been yielded. Once a line has been yielded it must not retry.

## artifact contract

### Files created

- `../substrate/tests/test_ollama_astream.py`

### Files modified

- `../substrate/src/substrate/adapters/models.py`

### Content assertions

- `models.py` contains `def thinking(self) -> bool` under `OllamaResponder`, returning `self._think`.
- `models.py` contains `async def astream_chat(` with parameters `prompt`, `tools`, `system`, `images`, returning an async iterator of `dict[str, object]`.
- `models.py` contains `def streamed_reply(self, content: str, final: dict[str, object]) -> ModelResponse`.
- `astream_chat` sets `payload["stream"] = True` after calling `self._request(...)`.
- The inline comment beside `"think": self._think` no longer says "force useful output into `content`"; the docstring `think` bullet no longer says a thinking model "return[s] EMPTY `content`".
- `test_ollama_astream.py` contains at least: a test that `thinking` is True for `think=True` and False by default; a test that `streamed_reply("abc", {"done_reason": "stop", "eval_count": 7, "prompt_eval_count": 3})` yields text `"abc"` and `usage.completion_tokens == 7`, `usage.prompt_tokens == 3`; a test that `streamed_reply` with `done_reason == "length"` raises RuntimeError.

### Command exit codes

- in `../substrate`: `uv run ruff check src/substrate/adapters/models.py tests/test_ollama_astream.py` returns 0
- in `../substrate`: `uv run ruff format --check src/substrate/adapters/models.py tests/test_ollama_astream.py` returns 0
- in `../substrate`: `uv run mypy --strict src/substrate/adapters/models.py` returns 0
- in `../substrate`: `uv run pytest tests/test_ollama_astream.py -q` returns 0

## observation contract

- No live model call is required for this sprint. `astream_chat`'s network path is exercised by sprint 554b's session test (which monkeypatches it) and by the live observation in 554b.

## done criteria

`OllamaResponder` can stream `/api/chat` as NDJSON and assemble a reply from the final line, with a public `thinking` read and honest comments; the four commands above are green and nothing else in the kernel changed.

## notes

- The retry shape to copy is `_achat`'s: `for attempt in range(self._max_retries)`, on `httpx.HTTPError` capture `last_body`, sleep `1.0 * (2 ** attempt)`. For a stream, break out of the retry loop the moment the first line is yielded.
- `httpx` is imported lazily inside the method, as everywhere else in this file (`# lazy: ...`).
- Read the NDJSON with `resp.aiter_lines()`, skipping blank lines, `json.loads` each. `json` is already imported at module level (sprint 554a added it); if it is not, add it beside `import os`.
- Do not touch `CliResponder`, `DeterministicResponder`, `StreamingResponder`, or `protocols.py`.

## self-review checklist

- [x] Scope is concrete and bounded: one class, three members, one test file.
- [x] `context_files` names the exact members.
- [x] Signal contract: no new envelope, invariants checkable.
- [x] Artifact contract gradable by grep and four commands.
- [x] Functional but no UI behaviour, so no observation contract beyond the note.
- [x] Sprint size: one file of source plus one test file, one concept.

# Sprint 739 — an Ollama model that declares no tools is sent none, and the session says so

```yaml
---
id: 739
status: pending
phase: ollama capabilities
pass_kind: behavior
---
```

## scope

On 2026-12-30 a session on `huihui_ai/Qwen4-abliterated:latest` under Ollama 0.40.19 failed on its first message: `HTTP 400 … does not support tools`. Ollama 0.40.19 did not know the model's `qwen4` renderer, so `/api/show` listed `capabilities` `completion`, `vision`; Substrate sends tools to every Ollama model without reading that list. It already reads `thinking` from it (`ollama_probe.py`).

1. `topologies/session/model_drivers/ollama_probe.py`: `OllamaAnswer` gains `takes_tools: bool`, true when `capabilities` is empty or missing (cloud models report an empty list: Ollama does not say) or contains `"tools"`, false when the list is non-empty without `"tools"`. `OllamaProbe.takes_tools(name)`: true for a command-line driver, `deterministic` and an unreachable Ollama (as `supports_thinking` answers true then); else the answer's `takes_tools`.
2. `topologies/session/session_management/session_creation/from_manifest.py`: when `opening.ollama_probe.takes_tools(manifest.driver)` is false, the session's tools are `{}` and `SessionConfig.tools_withheld` is `"<model> declares no tools in Ollama's /api/show (capabilities: <the list>)"`; else `""`.
3. `SessionConfig` and `SessionStarted` gain `tools_withheld: str = ""`; the session-start producer records it.
4. The window: the renderer reads `tools_withheld` from `SessionStarted` into `PaneView` beside `driver`, by the same path `driver` takes; `startLine` in `src/renderer/views/transcript/TranscriptView.tsx` appends `; no tools: <tools_withheld>` when it is set.

## context_files

- `../sdd-kit-3/AGENTS.md`; `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md`; `topologies/session/model_drivers/ollama_probe.py`; `topologies/session/session_management/session_creation/from_manifest.py`; `topologies/session/configuration.py`, `events.py`, `producers/lifecycle.py`; `src/renderer/views/transcript/TranscriptView.tsx` and the controller code that sets `PaneView.driver` (find it with `git grep -n "driver" src/renderer/controller`); `harness/shakeout/context_window_recorded.ts`, `harness/gate_index/window_gates.ts`; `tests/support/served_ollama.py`.

## tests

- Red first, Python: with `served_ollama` answering `capabilities` `["completion"]`, a session has no tools and records `tools_withheld`; with `["completion","tools"]` and with `[]` it has its tools and records `""`. `served_ollama` gains a `capabilities` argument, default as now.
- Red first, spec: `startLine` with `toolsWithheld` set ends with `; no tools: …`.

## observation contract

- New gate `harness/shakeout/ollama_tools_withheld.ts`, built the way `harness/shakeout/context_window_recorded.ts` is, registered beside it in `harness/gate_index/window_gates.ts`. It opens a session on an installed Ollama model whose `/api/show` capabilities are non-empty without `tools` (the gate finds one with `/api/tags` and `/api/show`, e.g. `llama3:8b`; it skips with a message if none is installed), sends "Reply with the one word: ok", and checks: the turn ends without `model_error`; `SessionStarted.tool_suite` is empty and `tools_withheld` names the model; the pane's first line shows `no tools`. Shown red first on HEAD (the turn ends in `model_error`), then green.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole; read `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md` in full before writing Python.
- Tests first, shown red; then the code; then only the tests for what the card changes (never the whole suite); mypy on changed Python; `npx tsc --noEmit -p .` and `-p harness`; the changed spec files; `uvx pre-commit run --files <changed files>` (new files staged with `git add` first, since the index hooks read the index).
- No `@dataclass`; no comments in code except a file's top description; no model name typed in code or gate.
- Do not use `git stash`; do not stop or start Ollama or any app. Commit nothing, push nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

An Ollama model that declares no tools answers a message, and its session says it has no tools and why.

# Real-time delivery, flow control, and thinking levels — research and roadmap r1

*2026-12-08. The next phase of the streaming-model-output work, from watching the built version run. The shipped work (both repos, committed) streams the model's reasoning and reply into the record as frames and reveals them in the window at a rate set in settings. Running it surfaced one architectural gap and several wanted controls. This document records the research and the design; it changes no code beyond the settings-panel scroll already fixed (`332b6312`). Method: `../../../sdd-kit-3/AGENTS.md`.*

## What runs today

Every driver streams reasoning and reply as `ModelThinking` and `ModelReplyFragment` frames; the window grows the rows as frames arrive and meters each row's reveal with a pure cursor (`reveal_text.ts`) driven by a per-row `requestAnimationFrame`, at a rate read from `settings.ts` (`revealRate`, `revealRateThinking`, `revealUnit`). A loaded past session shows its text in full; only a live row meters.

## The gap the running app showed

Each row meters on its own clock. There is no shared timeline. The model and the tool loop run at full speed, and the record records them at full speed; only each box's display is delayed, independently. So with a slow reply rate, the reasoning box above still fills at 30–40 words a second while the reply box below lags, a tool call fires, and new reasoning starts — all while earlier text is still paying out. The viewer sees boxes racing each other, not one conversation unfolding in order.

The cause is the per-row cursor. The fix is a single cursor over the ordered live tail: one timeline that advances through the turn's events — reasoning, reply, tool call, next reasoning — in record order, at one pace, so nothing in the view jumps ahead of it.

## Two realities, and the barrier

The Architect named two levels of reality; the design holds both, because the record is immutable truth and the display is a presentation layer.

- **The record is always real time.** The model thinks and acts as fast as it can; the record captures it as it happens. This does not change (the kernel plan's constraint 1).
- **The display is paced.** A single display cursor walks the recorded stream in order. How far it may lag real time is a policy.

Three policies, all one mechanism with different bounds:

1. **Real-time.** The cursor sits at the head: show each frame as it lands. No delay. This is the view for watching the reasoning to interrupt — the viewer sees every part of the thinking the instant it exists.
2. **Bounded offset.** The cursor trails real time by a fixed, capped lag — enough for a smooth look, never so far behind that the view is stale.
3. **Strict paced.** The set rate is the truth: the cursor advances at the rate and the view reveals every unit — reasoning, reply, tool call — in order, one at a time, and shows nothing ahead of the cursor. A tool call appears in the view only when the cursor reaches it.

The barrier question the Architect raised — "can we fully stop that?" — splits in two, and the split matters:

- **Display barrier (presentation-only, achievable now).** The view withholds a tool call, a reply, or the next reasoning until the cursor reaches it. The model has already run and the record already holds the future; the view simply hasn't shown it. This gives the "nothing runs ahead in the view" feel without touching the kernel.
- **Model barrier (kernel, deeper, optional).** The runtime actually pauses generation and tool execution until the display catches up, so the model does not run ahead at all. Substrate has pause and resume in the session vocabulary (`RunPaused`/`RunResumed`) and an interrupt path, so a barrier is reachable, but pacing live generation to a display clock is a real design decision and is not built. It belongs behind strict mode as an advanced option, not in the first cut.

The honest default: build the single display cursor with the three policies. The display barrier delivers the strict feel. The model barrier is a later, separate choice.

## The primary use case: watch the reasoning, and steer it

The Architect's driving case: a viewer wants to see every part of the usually-hidden reasoning as it happens, to interrupt at the right moment or to carry what the reasoning said into the next prompt. Reasoning can be long. So the viewer wants to be in the stream, at real time or close to it, and to control its speed by hand while it runs.

This argues for live flow control, not only a settings value:

- **Speed the reveal up and down on the fly, by key.** A playback-rate control — the media-player metaphor, not zoom. Faster and slower keys step `revealRate` (and, held with a modifier, `revealRateThinking`) live, without opening settings. Candidate chords, to be fixed against `keymap.ts`'s existing map (⌘⇧E is the editor toggle, so it is taken): a bracket pair for slower/faster, or ⌘ with `,`/`.` — the builder picks a pair that does not collide and reads as speed.
- **Pause and resume the reveal.** A key holds the cursor where it is and resumes it, so the viewer can stop on a line of reasoning, read it, and let it run on. This is a display pause (the record keeps arriving); a model pause is the deeper barrier above.
- **Jump to live.** A key snaps the cursor to the head (drop any lag, show everything now), for when the viewer has read enough and wants the current state.
- **Expand or collapse the reasoning.** Today `ThinkingCard` is collapsible by click. Add a key to expand or collapse the reasoning row, the analogue of the tool-output expand the Architect referred to as ⌘E. A candidate is ⌘T or ⌘⇧T; the builder verifies no collision in `keymap.ts` and picks the most natural free chord.

## Default rate and mode presets

Reasoning's default rate is probably too slow for most work; a viewer who only wants the answer should not wait on the reasoning. Two things to decide when this is carded, from the modes above:

- A higher default reasoning rate (or a default of real-time for reasoning), so reasoning does not gate the answer unless the viewer chose to watch it.
- A small set of named presets rather than raw numbers: "watch the reasoning" (real-time or near it, reasoning visible and expanded), "just the answer" (reasoning fast or hidden, reply metered), and "real-time" (no delay anywhere). Each preset is a point in the one mechanism (rate + unit + policy per channel), so presets and the raw dial coexist.

## Thinking level — control how much the model reasons, per driver

Distinct from how fast the view reveals reasoning: how much the model reasons at all. Each driver exposes a reasoning-effort knob; Substrate today carries only a boolean. The research, with its hedges:

- **Ollama.** The `think` field takes a level for reasoning models, not only a boolean. `gpt-oss` accepts `low`, `medium`, `high`; booleans are ignored for it and it cannot be fully disabled (lowest is `low`); one guide says the default is `medium` (secondary). Other thinking models still take `true`/`false`. Source: Ollama's `docs/capabilities/thinking.mdx`.
- **Claude Code.** A headless run takes `--effort low|medium|high`, and `MAX_THINKING_TOKENS` caps the thinking budget, with 0 (or thinking disabled) turning it off. These come from third-party guides and a release summary, not the official CLI reference; verify against `claude --help` on the installed version.
- **Codex.** `model_reasoning_effort` set in `~/.codex/config.toml` or per run with `-c model_reasoning_effort="high"`. Values reported as `minimal`, `low`, `medium`, `high`, `xhigh` (some sources add `max`/`ultra`); version- and model-dependent. Default disputed (unset, or `medium`). Verify against the installed `codex`.
- **cursor-agent.** No reliable headless effort flag. Model-string suffixes or bracket variants (`claude-opus-4-8[...,effort=high]`) appear in forum requests as unofficial or wished-for, and a reasoning-suffix bug was reported. Treat cursor as unsupported for level control until confirmed with `cursor-agent --list-models` / `--help` on the installed version; record it as a known gap, do not fake it.

Substrate's current mechanism and the extension point: `driver_params` on a session (`substrate/src/substrate/session/registry.py`), set by `PATCH /api/session/<id>` / `set_driver_params`, validates `think` as a **bool** (`registry.py:802`) and the `OllamaResponder` reads `think` as a bool (`models.py`). To support levels: widen `driver_params.think` (or add `reasoning_effort`) to accept the driver's level string, validate it per driver, and pass it — into `OllamaResponder._request`'s `think` for Ollama, and into the CLI driver's flags (`claude --effort`, `codex -c model_reasoning_effort=`) via the driver profile in `substrate-ui/server.py` (the `stream_flags`/profile path). Surface it as a slash command, as `/think` is today, extended from on/off to the driver's levels, with the levels the driver actually accepts (and a plain refusal for cursor until it supports one).

## Roadmap

The one job, continued. Done when a viewer can watch reasoning and reply unfold on one timeline, drive the speed and the reasoning level live, and read a loaded session instantly.

| # | Work | Repo | Depends on | Pass |
|---|---|---|---|---|
| done | Settings panel scrolls, keeps its width (`332b6312`) | substrate-ui | — | — |
| R1 | Single timeline cursor over the live tail: one ordered reveal across reasoning, reply, and tool rows, replacing the per-row cursor; the display barrier (nothing shown ahead of the cursor) | substrate-ui | shipped reveal | functional |
| R2 | The three policies — real-time, bounded offset, strict paced — as one mechanism, selected in settings; a higher default reasoning rate and the named presets | substrate-ui | R1 | functional |
| R3 | Live flow control by key: faster/slower, pause/resume, jump-to-live, expand/collapse reasoning; chords fixed against `keymap.ts` | substrate-ui | R1 | functional |
| R4 | Thinking-level control: widen `driver_params` to a per-driver reasoning level, validate and pass it (Ollama `think` level; `claude --effort`; `codex model_reasoning_effort`; cursor recorded as unsupported), and a slash command | substrate (kernel) + substrate-ui (slash command, profile flags) | — | bridge |
| R5 (optional) | Model barrier: pace or pause generation to the display clock in strict mode, built on `RunPaused`/`RunResumed` | substrate (kernel) | R2 | functional |

R4 is independent of R1–R3 (effort vs reveal are different knobs) and can run in parallel. R5 is optional and deepest; defer until strict mode (R2) is in use and the display barrier proves insufficient.

## Sources

- Ollama thinking levels: `https://github.com/ollama/ollama/blob/main/docs/capabilities/thinking.mdx`; `https://freakyjolly.com/ollama-thinking/`.
- Claude Code effort / thinking budget: `https://code.claude.com/docs/en/headless`; `https://claudelab.net/en/articles/claude-code/claude-code-extended-thinking-production-guide-2026`.
- Codex `model_reasoning_effort`: `https://codexinsider.com/config/model-reasoning-effort/`; `https://continuumcode.ai/guides/codex-cli/`.
- cursor-agent reasoning level (no reliable headless flag): `https://forum.cursor.com/t/cursor-cli-agent-model-ignores-reasoning-thinking-level-suffix/159748`; `https://forum.cursor.com/t/expose-max-mode-for-headless-cursor-agent-print-execution/166345`; `https://cursor.com/docs/cli/reference/parameters`.
- Code seams: `substrate-ui/web/reveal/transcript/reveal_text.ts`, `web/app/state/settings.ts`, `web/app/keymap.ts`, `web/app/Dialogs.tsx`; `substrate/src/substrate/session/registry.py` (`driver_params`, `set_driver_params`), `substrate/src/substrate/models/models.py` (`OllamaResponder` `think`), `substrate-ui/server.py` (driver profiles, `stream_flags`).

# RESEARCH — thinking output on the CLI drivers (recentered)

*2026-11-30, round 2. Supersedes `RESEARCH-2026-11-30-thinking-output-cli-drivers-r1.md` (moved to `superseded/`). Round 1 was written from the committed fixtures and the repo alone; the Architect corrected it: "you didn't do any real research outside the project." This round is grounded in the external documentation and the actual tools on this machine. The sources are named; the parts still unverified are named as unverified.*

## 0. What changed since round 1

Round 1 got one thing right and missed the actual shape of the problem.

**Right:** the `/think` switch does not map to the CLI drivers. There is no `think: true|false` request parameter on Claude Code, Codex, or Grok Build (formerly cursor-agent).

**Wrong, in two ways, from not looking outside:**

1. Round 1 framed thinking as a *binary on/off* property. It is not. On every CLI driver thinking is a **spectrum** — an effort level, a thinking budget, or a model choice — never a flag. The Ollama `think: bool` is the odd one out in the industry, not the norm.
2. Round 1 concluded Claude Code and Codex thinking text was "unknown, needs a probe" and treated that as a dead end. The external docs show thinking *text* is first-class and forwardable on both; what is unverified is only the exact event shape Substrate's current parsers would receive, not whether the text exists at all.

Also: **cursor-agent is gone.** It is now **Grok Build** (`docs.grok.com/build`), and `docs.grok.com/developers` documents its models. The binary on this machine is still `cursor-agent` (2026.11.22) but the product and its reasoning surface are Grok's.

## 1. The one finding that holds for every driver

**Every CLI driver already reports thinking tokens in its stream's usage block, even when it is zero.** This is the load-bearing, always-available signal, independent of any text capture:

- **Claude Code** `result` event: `usage.output_tokens_details.thinking_tokens`, and `modelUsage.<model>.thinkingTokens`.
- **Codex** `turn.completed`: `reasoning_output_tokens`.
- **Grok Build (cursor)** `result`: `usage` with `outputTokens` (and thinking arrives as its own `thinking` events, see §3).

Consequence: Substrate can record "this turn used N thinking tokens" for **every** driver today, with a one-line read in each parser, even before any text capture is built. That is a materially smaller and safer first step than round 1's "capture the text" framing.

## 2. Claude Code — thinking is effort, not a flag

Sources: `code.claude.com/docs/en/model-config.md` (§ "Adjust effort level"), `code.claude.com/docs/en/costs.md` (§ "Adjust extended thinking"), `code.claude.com/docs/en/headless.md`, and the local `claude --help` (2.1.332).

- **Effort levels, not on/off.** `--effort <low|medium|high|xhigh|max>` "control[s] adaptive reasoning, which lets [the model] decide whether and how much to think on each step based on task complexity." The `/effort` command and the `/model` picker set it per session. This is the real analogue of `/think`, and it is a five-point scale, not a boolean.
- **Thinking is on by default and cannot be turned off on the current models.** The costs doc, verbatim: "You can't turn off thinking on Opus 5.5, Sonnet 5.5, Haiku 5.5, or the Fable models, which always use extended thinking." So a `/think off` has no meaning on the default models; the only levers are a lower effort level, or `MAX_THINKING_TOKENS` to shrink the budget (on models with a fixed thinking budget; adaptive models ignore it).
- **Thinking tokens are billed as output tokens** and reported as `thinking_tokens` / `thinkingTokens` (§1).
- **Thinking text is forwardable.** `--include-partial-messages` streams partial message chunks as they arrive; `--forward-subagent-text` (and its env `CLAUDE_CODE_FORWARD_SUBAGENT_TEXT`) forwards "the run's text and thinking blocks" so a run's transcript can be reconstructed. The headless doc says this forwards subagent messages "at every nesting depth," with a version threshold (v2.1.86 for tool blocks, v2.1.265 for the first user message and its text/thinking blocks). What the local help text states: `--forward-subagent-text` "Forward subagent text and thinking blocks as assistant/user messages with parent_tool_use_id set."

Open, probe-required (unchanged from r1, now more positive): whether the *main* (non-subagent) conversation's thinking arrives in `--output-format stream-json --verbose --include-partial-messages` as a `thinking` content block, and its exact field shape. The docs establish thinking blocks exist and are forwardable; they do not pin the stream-json shape of the top-level conversation's thinking. The one thing the committed fixture (`claude.jsonl`, thinking_tokens 0) cannot tell us.

## 3. Grok Build (formerly cursor-agent) — thinking text streams today, effort is a parameter

Sources: `docs.grok.com/build` (the Agents Window), `docs.grok.com/developers/model-capabilities/text/reasoning.md`, and the local `cursor-agent --list-models` (2026.11.22).

- **The binary is `cursor-agent`; the product is Grok Build.** The tool Substrate's `KNOWN_CLI_ADAPTERS` calls `cursor-agent` is the renamed Grok Build agent, documented at `docs.grok.com/build`.
- **Thinking text already streams.** The committed fixture `cursor.jsonl` carries `{"type":"thinking","subtype":"delta","text":…}` lines bracketed by `{"type":"thinking","subtype":"completed"}` — real reasoning, word-granularity, live. Round 1 was right about this; it remains the drop-in.
- **Effort is a parameter with an explicit "off".** Grok's reasoning models take `reasoning_effort` with `none|low|medium|high|xhigh`. `none` is "No reasoning," but it is "available only on grok-4.3"; on grok-4.5/4.6/4.7 "reasoning cannot be disabled, and a request with `none` returns a 400." So even Grok, which has the closest thing to an off switch, only honors it on one model.
- **The model list encodes thinking and effort in the name.** `cursor-agent --list-models` shows `grok-4.7-low/medium/high/xhigh`, `claude-opus-5-thinking-high`, `claude-fable-5-thinking-high`, `gpt-5.6-sol-high/xhigh`, `composer-2.5` (capabilities: "agent, thinking, images"). Thinking and effort are picked by *model name + effort suffix*, not a per-call flag.
- **Reasoning tokens are reported**, and Grok additionally exposes encrypted reasoning content (`include: ["reasoning.encrypted_content"]` on the Responses API, always returned for grok-4.7) — pass-back ciphertext so reasoning survives multi-turn history managed by the client. That is Grok's own answer to "persist the reasoning"; Substrate's answer is its own record, which is the same job done differently.

## 4. Codex — reasoning tokens reported, reasoning is a model property

Sources: `developers.openai.com/learn/codex`, `developers.openai.com/codex/llms.txt`, and the local `codex --help` / `codex exec --help` (0.157.0).

- **No effort flag surfaced on the CLI.** `codex exec` has `-m/--model`, `--json` (JSONL events), sandbox/profile flags — no `--effort`, no `--reasoning`. Reasoning is a property of the model chosen (`o3`, and the `gpt-5.x-codex-*` variants cursor's list shows with `low/high/xhigh` suffixes are cursor's own labeling of the same models).
- **Reasoning tokens are reported**: `turn.completed` carries `reasoning_output_tokens` (§1).
- **Reasoning text shape**: the OpenAI docs (Responses API) model reasoning as `reasoning` content items with `reasoning_tokens` in usage, and there is an explicit "Reasoning" / "Reasoning models" section. What the CLI's `--json` stream emits for a reasoning model's thinking text is the unverified part — the committed `codex.jsonl` fixture used a non-reasoning call (`reasoning_output_tokens: 0`).

## 5. The conceptual correction: three shapes, one rule

Thinking surfaces on a CLI driver in one of three shapes, none of which is the Ollama binary:

| Driver | How thinking is turned up/down | How much is spent | Text |
|---|---|---|---|
| Claude Code | effort level (`--effort`/`/effort`), budget (`MAX_THINKING_TOKENS`) | `thinking_tokens` | forwardable (`--forward-subagent-text`, `--include-partial-messages`) |
| Grok Build | `reasoning_effort` (`none` only on grok-4.3), model name | `reasoning_tokens` (usage) | streams as `thinking` deltas today |
| Codex | model choice (`-m`), no effort flag | `reasoning_output_tokens` | reasoning items in the API; CLI stream shape unverified |

The one rule: **thinking is never a boolean on the CLI drivers; it is a model-plus-effort choice, and every driver reports its thinking token spend in the stream.** Ollama's `think: bool` is the anomaly.

## 6. What this means for Substrate

1. **The `/think` toggle is the wrong control for CLI drivers, and the gap is worse than round 1 said.** It is not just "accepted and ignored" — there is no binary to map it to. The honest control for a CLI session is the model picker (`driver_version`, already wired to `--model` on claude/codex) plus, where it exists, an effort level (Claude's `/effort`; Grok's `reasoning_effort`). Those are separate, per-driver work, not a rename of `/think`.

2. **The thinking-token count is the right first build.** It works for every driver, is already in every parser's input, and costs one field read per parser. It gives the record "this turn spent N thinking tokens" regardless of whether text is capturable.

3. **Thinking text is a per-driver follow-on, and the ranking changed.** Grok Build (cursor) is still first and fully proven. Claude Code is no longer "unknown" — thinking blocks are forwardable, so the open question is only the stream-json shape of the main conversation's thinking, which a live probe answers. Codex text is the least certain.

4. **The switch UI should stop implying an effect on CLI sessions**, and the bar-line tail entry should reflect the driver's real surface (effort level or model) rather than a tri-state `on/off/auto` that means nothing there.

## 7. What is unverified, and what is verified

Verified from external docs + local binaries this round: the effort-level model (Claude, Grok), the "cannot turn thinking off on Opus/Sonnet/Haiku/Fable" fact, `MAX_THINKING_TOKENS`, `--forward-subagent-text` and `--include-partial-messages` flags (from `claude --help`), Grok's `reasoning_effort` and its `none`-only-on-grok-4.3 restriction and encrypted-reasoning content, Codex's `--json` and `reasoning_output_tokens`, and cursor-agent's current model list encoding thinking/effort in names.

Unverified, probe-required (spends money / uses credentials / needs a thinking model pinned — the Architect's call, not agent-resolvable):
- The stream-json shape of Claude Code's *main* conversation thinking blocks under `--include-partial-messages`.
- The `--json` stream shape of Codex reasoning text for a reasoning model.

Round 1's cursor finding stands as the one thing buildable today with no probe.

## 8. Build order (revised)

1. **Thinking-token counts on all three parsers** — one `StreamUsage` field (`thinking_tokens`), read from the existing usage blocks, recorded on the turn's usage. No new kind, no text, works everywhere. Smallest, driver-agnostic, highest value.
2. **Grok Build (cursor) thinking text** — the r1 plan unchanged: a `StreamThinking` item, cursor parser accumulation on `thinking/delta` → emit on `thinking/completed`, `_harness_stream` widened to yield `ModelThinking` frames. Proven, buildable now.
3. **Claude Code thinking text** — gated on the live probe; if the probe shows the block shape, the parser reads it and emits `ModelThinking` the same way.
4. **The honest control surface** — model picker already maps `driver_version` → `--model`; an effort-level control for Claude (and Grok's `reasoning_effort`) is separate design work, not a rename of `/think`.

## 9. Sign-off

Round 2, 2026-11-30. Recentered on the external documentation and the tools on this machine. The correction to round 1: thinking is never a boolean on the CLI drivers — it is effort plus model choice — and every driver reports its thinking-token spend in the stream, which is the right first build. Grok Build (the renamed cursor-agent) streams thinking text today; Claude Code's thinking is forwardable with named flags; Codex reports reasoning tokens. The `/think` switch has no CLI analogue and should stop implying one.

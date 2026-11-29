# RESEARCH-2026-11-28-vision-tools — the model reads images: what is already true and what is missing

*2026-11-28, round 1. The ask (chat, 2026-11-28): how to develop vision tools for Substrate; what is best in class; what the comparable tools do; how to do it on kimi-k3:cloud through Ollama, inside the session topology, while the kernel is mid-refactor; reuse existing libraries, build only what must be custom. Every command below ran on this machine on 2026-11-28; every quote is verbatim.*

---

## 1. The driver already sees

`/api/show` for `kimi-k3:cloud` (Ollama 0.40.13, localhost:11434) reports `capabilities: ["vision", "thinking", "completion", "tools"]` and `kimi-k3.context_length: 1048576`.

The live probe: a 256×256 PNG built with the Python standard library — blue strip across the top, red square centered, white ground; 1,228 bytes, 1,640 base64 chars — sent in the `images` field of Ollama's native `/api/chat`:

```
POST localhost:11434/api/chat
{"model": "kimi-k3:cloud", "stream": false, "think": false,
 "messages": [{"role": "user", "content": "Describe this image...", "images": ["<base64>"]}],
 "options": {"num_ctx": 32768, "temperature": 0}}
```

Reply: "A blue horizontal rectangle sits at the top of the image, while a red square is centered below it." `done_reason: stop`, `eval_count: 28`. Vision on the session's own driver works today. No kernel change is a precondition for the mechanism — only for doing it inside a session.

## 2. Which installed models see

Probed via `/api/show` capabilities, 2026-11-28:

| Model | capabilities |
|---|---|
| kimi-k3:cloud | vision, thinking, completion, tools |
| glm-5.3-flash:cloud | completion, thinking, tools, vision |
| kimi-k2.7-code:cloud | vision, thinking, completion, tools |
| kimi-k2.6:cloud | vision, thinking, completion, tools |
| glm-5.3:cloud | completion, thinking, tools |
| nemotron-3-super:cloud | completion, thinking, tools |
| deepseek-v4-pro:cloud | completion, tools, thinking |
| llama3.2:1b | completion, tools |
| qwen2.5:7b-instruct | completion, tools |
| deepseek-v4-flash:cloud | (no capabilities field) |
| qwen3-coder:480b-cloud | (no capabilities field) |
| glm-5.1:cloud | (no capabilities field) |

A missing field is "unknown", not "no vision" — the posture `ContextTokensUnknown` takes for a missing context length (`../substrate/src/substrate/adapters/models.py:75`). `glm-5.3-flash:cloud` is the cheap vision specialist when the main driver lacks sight.

## 3. The kernel's seams are shaped for this

- `../substrate/src/substrate/types.py:146` — `ModelRequest` is `{prompt, system}`. No images field. The one record that must grow.
- `../substrate/src/substrate/adapters/models.py:338` — `OllamaResponder._request` builds the `messages` array; the user message is where an `images` array attaches.
- The kernel's pattern for optional driver surfaces is a `@runtime_checkable` Protocol: `ToolCallingResponder` (models.py:89), `StreamingResponder` (:110), `DriverMetadata` (:132), `ModelIntrospection` (:156). A `VisionCapable` probe fits the pattern; `/api/show`'s capabilities list is the ground truth, the same endpoint `context_tokens()` already probes.
- `../substrate/src/substrate/record/blobstore.py` — the content-addressed blob store exists: write-ahead, fsynced before the referencing frame (:51), referenced as `{"$blob": "sha256:<hex>", "bytes": n}` (:6), hash-verified on read (:75). Image bytes belong there, never inlined in an event. `tool_loop/tools.py:111` already names the pattern ("blob-offload").
- `../substrate/src/substrate/topologies/session/transcript.py:277` — the attachment renderer's convention is `[attached <kind> <label>]`; its comment: "One with no text (an image before a responder takes images, a folder) is its header line alone." The placeholder waits; the work fills it.
- `ToolResult.output` is `Any`, RFC-8785-encodable (`tool_loop/__init__.py:95`). A dict carrying a `$blob` ref plus dimensions fits with no schema change.
- The blob-offload threshold is ~16 KiB (app BLACKBOARD, 2026-11-21, the deferred tool-caps entry); a ToolResult that crosses it wedges the loop. An image-ref dict is hundreds of bytes. The bytes never cross the bus.

## 4. The refactor boundary

The kernel is in stage 7. Commits `68569771`, `ef14b27b`, `0160d14f` touch `topologies/session/__init__.py`, `topologies/session/turn.py`, `topologies/session/views.py`, `constants.py`, and the session signals. The tree is dirty: `process/BLACKBOARD.md` modified, `process/sprints/sprint-429-registry-split.md` untracked and unread. The image work's files — `types.py`, `adapters/models.py`, `topologies/tool_loop/tools.py` — are not stage-7 surfaces as of `0160d14f`. The session-topology branch (plan V6) touches files stage 7 is moving; it sequences after the registry split or rebases on it.

## 5. The capture substrate is already in substrate-ui

- `substrate-ui/node_modules/.bin/playwright` exists; the shakeout gates drive the real window with it.
- `substrate-ui/captures/` holds gate screenshots (`see-19b-blank.png`, `see-21a-toolrows.png`, `see-activity-live.png`). Its README: new gate captures land under `runs/packaged/<sprint-id>-<stamp>/`.
- Google Chrome and Firefox are installed in `/Applications`. Headless Chrome (`--headless --screenshot`) captures a web page with no new dependency.
- `screencapture` captures the screen; the runbook's troubleshooting table names the Screen Recording permission it needs (§10).
- `sips` reads and rewrites image dimensions; it is the downscale tool.

The app makes screenshots. The missing link is the model reading them.

## 6. What the other tools do

The substrate's tool suite was designed from the source of three agents, recorded in `../substrate/docs/tool-loop/tool-loop-tool-suite.md`: opencode (`packages/core/src/tool/`), Cline (`sdk/.../tools/definitions.ts` + `tool-policies.ts`), aider (`editblock_coder.py`). The convergent patterns: typed schemas, errors as observations, capped output, exec timeouts, surgical edit. None of the three gave the model a general image tool at that reading.

Cline's README (fetched 2026-11-28) lists "browse the web" among the VS Code extension's core features. Prior knowledge, not re-verified this turn: Cline's browser action runs headless Puppeteer and feeds `page.screenshot()` back to the model as an image block — the field's reference pattern for agent vision. Claude Code's web tools return text only (prior knowledge, same marking).

## 7. What could not be checked

- Cline's browser tool source this turn; §6's Puppeteer detail is prior knowledge.
- kimi-k3:cloud on a large real screenshot. The probe was a 1,228-byte synthetic PNG. A full-page capture needs a downscale test before layout readings are trusted; the test is part of plan V5.
- `sprint-429-registry-split.md` is unread. The "stays clear" claim in §4 holds for the committed stage-7 files, not for whatever the registry split moves.

---

*One consumer among others: the website research (`../2026-11-28-website/`) reads the comparable tools' sites as page captures once these tools exist, but that work runs in parallel and does not wait on this one. The plan is `PLAN-2026-11-28-vision-tools-r1.md`.*

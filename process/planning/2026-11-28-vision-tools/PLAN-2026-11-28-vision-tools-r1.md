# PLAN-2026-11-28-vision-tools-r1 — the build, reuse-first

*2026-11-28, round 1. The research is `RESEARCH-2026-11-28-vision-tools.md`. The order below puts the general capability first (V1–V3) and the substrate-native record work after (V4, V6); V5 is one consumer, the website research's visual pass, which runs in parallel and does not gate this work. V1–V5 touch no file the kernel's stage-7 refactor is moving (research §4); V6 does, and sequences after the registry split lands or rebases on it. Kernel items (V1, V4, V6) are sprints in `../substrate` under its own cards; V2, V3, V5 are kernel tool-suite work in the same repo's `topologies/tool_loop/tools.py`.*

---

## V1 — the model seam takes images (kernel)

- `../substrate/src/substrate/types.py:146`: `ModelRequest` gains `images: tuple[str, ...] = ()` — base64 payloads. Frozen, RFC-8785-encodable, like the rest of the seam's records. Default empty: every existing caller and record is unchanged.
- `../substrate/src/substrate/adapters/models.py:338`: `OllamaResponder._request` puts the tuple on the user message's `images` array when non-empty.
- A `VisionCapable` `@runtime_checkable` Protocol beside `ModelIntrospection` (models.py:156), probed from `/api/show`'s `capabilities` list — the same endpoint and the same unavailable/unknown posture as `context_tokens()`. A driver that reports no `vision` capability, or no capabilities field, is treated as sightless; the caller falls back to the text-only rendering.
- `DeterministicResponder` ignores the field. CI records stay byte-identical.

## V2 — `read_image(path)` (kernel tool)

In `../substrate/src/substrate/topologies/tool_loop/tools.py`, READ-ONLY class, `deterministic=False`:

1. Read the file; reject anything `sips` cannot identify as an image.
2. Downscale with `sips` so the long edge is at most 1,568 px (the probe in research §1 used a 256 px image; the downscale bound is the token-cost control, and 1,568 is the common vision-model input scale — verify against kimi-k3:cloud in V5 and adjust).
3. Write the bytes to the run's blob store (`record/blobstore.py`: write-ahead, hash-verified).
4. Return `{"$blob": "sha256:<hex>", "bytes": n, "width": w, "height": h}` — hundreds of bytes, under the ~16 KiB offload threshold (research §3).

## V3 — `fetch_url_image(url)` (kernel tool)

Same file, same class. Headless Chrome (`/Applications/Google Chrome.app`, installed) with `--headless --screenshot --window-size=1440,900`, output to a temp file, then the V2 pipeline from step 2. No Playwright in the kernel: Playwright stays in substrate-ui's gates, where it already lives. Errors are observations: a missing Chrome or a failed capture returns `ToolResult(ok=False, error=...)`, the suite's standing discipline.

A `screenshot(path?)` variant over `screencapture -x` is the same shape and can ship in the same sprint; it needs the shell's Screen Recording permission (runbook §10) and fails loud without it.

## V4 — the record holds the pixels (kernel)

No new mechanism: the blob store is the mechanism (research §3). This item is the convention, stated once and tested: image bytes are always `$blob` refs; an event never inlines image data; a replayed run reads the same immutable blobs the live run wrote, so replay sees the same pixels. The test: a recorded run with an image tool result replays byte-identical.

## V5 — the first consumer: reading a rendered page

With V1–V3 in, a session reads a web page as pixels, not only as text:

1. `web_fetch` the URL — the copy.
2. `fetch_url_image` the same URL — the rendered page.
3. The model reads the capture and the copy together.

The website research (`../2026-11-28-website/`) is one such consumer and runs in parallel; it does not gate this plan. Before trusting layout readings of any full-page capture: one downscale test against kimi-k3:cloud (research §7), the result recorded in the research document's next round.

## V6 — the session topology fills the placeholder (kernel, after the registry split)

`../substrate/src/substrate/topologies/session/transcript.py:277` already renders an attachment with no text as its header line alone — "an image before a responder takes images". The branch: when a tool result carries an image ref and the driver probes `VisionCapable`, the next `ModelRequest` carries the image (V1's field); otherwise the header-line rendering stands. This touches the session topology during stage 7, so it sequences after `sprint-429-registry-split` lands or rebases on it.

---

## What is deliberately not in this plan

- **No new dependencies.** `sips`, `screencapture`, headless Chrome, and the blob store are already on the machine or in the kernel. Playwright is not added to the kernel.
- **No approval gate.** The tools are READ-ONLY by side effect (a temp file, a blob write) and `deterministic=False`, the same class as `web_fetch`. The suite's recorded posture stands: autonomy by default, gating opt-in (`tool-loop-tool-suite.md`, "Where we diverge").
- **No image generation.** The ask is reading, not writing.
- **No vision router topology.** `glm-5.3-flash:cloud` as a sighted specialist (research §2) is a session-config choice, not new code.

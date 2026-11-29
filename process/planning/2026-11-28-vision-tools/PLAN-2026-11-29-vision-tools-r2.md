# PLAN-2026-11-29-vision-tools-r2 — the build, reuse-first

*2026-11-29, round 2. Replaces round 1 (`PLAN-2026-11-28-vision-tools-r1.md`). The research is `RESEARCH-2026-11-28-vision-tools.md`. Round 2 corrects four things round 1 got wrong or left vague: the blob threshold is 64 KiB now, not 16; the blob write in V2 is a new seam, not an existing one; the downscale test belongs in V2, not V5; and the registry split has landed, so V6 sequences now. The Cline image path in research §6 is now verified from source (see "The verified field reference" below). Kernel items (V1, V2, V3, V4, V6) are sprints in `../substrate`; V5 is the first consumer in the session.*

---

## The verified field reference (Cline, source-read 2026-11-29)

Research §6 marked Cline's browser-to-image path as prior knowledge. It is now read from source and confirmed:

- `apps/vscode/src/services/browser/BrowserSession.ts` drives headless Chrome via `puppeteer-core` (`launch`, `connect`). After every action (`doAction`, lines 378–479) it takes `this.page.screenshot({ encoding: "base64", type: "webp" | "png" })` and returns `data:image/<type>;base64,<bytes>` as the `screenshot` field of the action result. That base64 data URI is the image the model receives. Confirmed at lines 430–456.
- `sdk/packages/core/src/session/services/message-builder.ts` carries that image through to the model as an `image` content block, and enforces a media budget (`maxImageEncodedBytes`, `maxImageDecodedBytes`, `maxTotalMediaBytes`) that can replace an over-budget image with a text placeholder. Confirmed at lines 1417–1557.

The reference pattern: capture as base64, hand the model an image content block, cap the bytes. Substrate's V1–V3 do the same three things with its own pieces — `ModelRequest.images`, the `$blob` ref, and the 64 KiB offload threshold in place of a media-budget config.

---

## V1 — the model seam takes images (kernel)

- `../substrate/src/substrate/types.py:146`: `ModelRequest` gains `images: tuple[str, ...] = ()` — base64 payloads. Frozen, RFC-8785-encodable, like the rest of the seam's records. Default empty: every existing caller is unchanged.
- The field never reaches the record. `ModelRequest` is a build-time value handed to `driver.respond(...)`; the session records `PromptComposed` carrying `assembled_prompt: str`, not the struct. Traced: `ModelRequest` appears only in `respond` call sites, never in an emitted or recorded payload. So the field is off-wire entirely; there is no golden-master risk and no record change.
- `../substrate/src/substrate/adapters/models.py:338`: `OllamaResponder._request` puts the tuple on the user message's `images` array when non-empty.
- A `VisionCapable` `@runtime_checkable` Protocol beside `ModelIntrospection` (models.py:156), probed from `/api/show`'s `capabilities` list — the same endpoint and the same unavailable/unknown posture as `context_tokens()` (models.py:514). A driver that reports no `vision` capability, or no capabilities field, is treated as sightless; the caller falls back to the text-only rendering. Re-probed 2026-11-29: `kimi-k3:cloud` reports `capabilities: ['vision', 'thinking', 'completion', 'tools']`.
- `DeterministicResponder` ignores the field. CI records stay byte-identical.

## V2 — `read_image(path)` (kernel tool)

In `../substrate/src/substrate/topologies/tool_loop/tools.py`, READ-ONLY class, `deterministic=False`:

1. Read the file; reject anything `sips` cannot identify as an image.
2. Downscale with `sips` so the long edge is at most 1,568 px. 1,568 is the common vision-model input scale; it is a placeholder until graded.
3. Write the bytes to the run's blob store, then return a ref.

Step 3 is a new seam, not reuse. Round 1 wrote "write the bytes to the run's blob store" as if the tool loop already had a handle. It does not. `emit_tool_progress` reaches the runtime only through the `_CURRENT_RUNTIME` contextvar to call `runtime.inject_event` (tool_loop/__init__.py:160–169); no contextvar exposes `record.put_blob`. The new code:

- `from ...kernel.runtime import current_record_root` (returns the run's record path, or `None` outside a run — runtime.py:134).
- `from ...record.blobstore import BlobStore`; `ref = BlobStore(current_record_root()).put(bytes)` — write-ahead, fsynced, dedup, returns a `BlobRef(sha256=..., bytes=n)` (blobstore.py:50).
- Outside a run (`current_record_root()` is `None`), the tool raises a typed failure — the same posture as `emit_tool_progress`, which is a silent no-op outside a run.

Return `{"$blob": ref.sha256, "bytes": ref.bytes, "width": w, "height": h}`. The ref dict is hundreds of bytes, far under the 64 KiB offload threshold (sprint 431; research §3's "~16 KiB" is stale — it is 64 KiB now).

**The downscale test is part of V2's grade, not V5.** Round 1 deferred it to V5; that inverts the order — V2 bakes in a bound V5 tests later. V2's observation contract includes: capture a full-page screenshot at 1440×900, downscale to the 1,568-px bound, feed it to `kimi-k3:cloud` through the V1 path, and record whether layout readings hold. If they do not, lower the bound in V2 and re-grade. This removes V5's "verify the bound" dependency.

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

The website research (`../2026-11-28-website/`) is one such consumer and runs in parallel; it does not gate this plan. The downscale trust is settled in V2, so V5 needs no further layout test.

## V6 — the session topology fills the placeholder (kernel)

`../substrate/src/substrate/topologies/session/transcript.py:277` already renders an attachment with no text as its header line alone — "an image before a responder takes images". The branch: when a tool result carries an image ref and the driver probes `VisionCapable`, the next `ModelRequest` carries the image (V1's field); otherwise the header-line rendering stands.

The registry split has landed. Commit `70f41b33` ("session registry: split into three services behind a facade") is in `main`. The card `sprint-429-registry-split.md` still reads `status: pending`; that is a stale status field, not an open precondition. V6 sequences now, against the split tree, or rebases on it.

---

## What is deliberately not in this plan

- **No new dependencies.** `sips`, `screencapture`, headless Chrome, and the blob store are already on the machine or in the kernel. Playwright is not added to the kernel.
- **No approval gate.** The tools are READ-ONLY by side effect (a temp file, a blob write) and `deterministic=False`, the same class as `web_fetch`. The suite's recorded posture stands: autonomy by default, gating opt-in (`tool-loop-tool-suite.md`, "Where we diverge").
- **No image generation.** The ask is reading, not writing.
- **No vision router topology.** `glm-5.3-flash:cloud` as a sighted specialist (research §2) is a session-config choice, not new code.

---

## Round-2 corrections, one line each

- Research §3 "~16 KiB offload threshold" and V2's "16 KiB" → 64 KiB (sprint 431, committed `cbf54b3e`).
- V2 step 3 names the seam: `current_record_root()` + `BlobStore.put`, following the `emit_tool_progress` contextvar template.
- The downscale test moved from V5 into V2's grade.
- V6 sequences now; `sprint-429-registry-split` is landed (commit `70f41b33`), its card's `status: pending` is stale.
- Research §6's Cline detail is now verified from source; the "The verified field reference" section above records it.

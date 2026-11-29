# Sprint 548 — V6: the session carries image refs into the model call

```yaml
---
id: 548
status: closed
status_note: 2026-11-29. Session topology resolves image-bearing tool results to base64 and attaches them to the next ModelRequest.images when the driver narrows to VisionCapable. _image_payloads helper added beside _own_record; respond site at line ~793 attaches images=. VisionCapable exported from substrate.adapters (__init__.py import + __all__) — sprint 544 added the class to models.py but not the package re-export, which the card missed; fixed here. Graded by supervisor re-run: golden master 19 passed, mypy --strict clean, ruff check + format clean, test_tool_loop_topology.py 21 passed. Probe: ok=False and no-$blob results return (); a bad digest raises the blobstore ValueError.
phase: vision-tools
pass_kind: functional
depends_on: [544, 545]
plan: process/planning/2026-11-28-vision-tools/PLAN-2026-11-29-vision-tools-r2.md
---
```

## scope

When a turn's tool result carries an image ref dict (`{"$blob": "sha256:<hex>", "bytes": n, "width": w, "height": h}`, from `read_image`/`fetch_url_image`) and the session driver is vision-capable, the session topology resolves the blob bytes to base64 and puts them on the next `ModelRequest.images` (V1's field). The text-only fallback (the `[attached ...]` header line) stays unchanged. One verifiable property: with a `VisionCapable` driver, a `read_image` result is followed by a `ModelRequest` whose `images` tuple holds the base64 of the stored pixels; with a sightless driver, `images` stays empty.

## scope — exact changes

One file: `../substrate/src/substrate/topologies/session/__init__.py`.

1. Import `VisionCapable` from `...adapters`. The file already imports `Responder`, `ModelRequest`, `ModelUsage`, `DeterministicResponder`, `DriverMetadata`, `StreamingResponder`, `ToolCallingResponder` from `...adapters` (line 29). Add `VisionCapable` to that import list.

2. Add a module-level helper beside `_own_record` (line 1032), `_image_payloads`:

```python
def _image_payloads(results: list[dict[str, Any]], record_root: Path) -> tuple[str, ...]:
    """The base64 image payloads for a turn's image-bearing tool results (vision-tools, sprint
    548). A `read_image`/`fetch_url_image` result carries {"$blob", "bytes", "width", "height"};
    its bytes live in the record's blob store. Resolve each and base64-encode, so the tuple fits
    ModelRequest.images (V1)."""
    import base64

    from ...record.blobstore import BlobStore
    from ...types import BlobRef

    out: list[str] = []
    for r in results:
        if not r.get("ok", True):
            continue
        o = r.get("output")
        if not (isinstance(o, dict) and o.get("$blob") and o.get("width") and o.get("height")):
            continue
        data = BlobStore(record_root).get(BlobRef(sha256=o["$blob"], bytes=o["bytes"]))
        out.append(base64.b64encode(data).decode("ascii"))
    return tuple(out)
```

`BlobStore.get` strips the `sha256:` prefix itself and verifies the hash (blobstore.py:74). `Path` is already imported at the top of the file. `dict`, `Any` are available.

3. At the non-streaming `respond` call site (line ~793, the `else:` branch that reads `reply = await driver.respond(ModelRequest(prompt=prompt, system=system_text))`), attach the images. Change that one line to:

```python
                images: tuple[str, ...] = ()
                if isinstance(driver, VisionCapable) and driver.vision_capable():
                    images = _image_payloads(results, _own_record())
                reply = await driver.respond(
                    ModelRequest(prompt=prompt, system=system_text, images=images)
                )
```

The `vision_capable()` probe only runs on this path, and only when the driver narrows to `VisionCapable` (OllamaResponder); `DeterministicResponder` and `CliResponder` do not implement it, so `isinstance` fails and `images` stays `()`. The probe hits `/api/show` per call, matching `context_tokens`' posture.

Do NOT touch the driver-text path (line 598), the native tool-calling path (`achat_tools`, line 756), or the harness-stream path. Do NOT change `transcript.py`. Do NOT change `read_image`/`fetch_url_image`.

## prerequisites

- 544 (`ModelRequest.images` and `VisionCapable` exist).
- 545 (`read_image` produces the ref dict).

## context_files

Read each before editing:
- `../substrate/src/substrate/topologies/session/__init__.py` (imports line 29, `_own_record` line 1032, the `respond` site line 793)
- `../substrate/src/substrate/adapters/models.py` (`VisionCapable` line 181, `OllamaResponder.vision_capable` line 585)
- `../substrate/src/substrate/record/blobstore.py` (`BlobStore.get` line 74)
- `../substrate/src/substrate/types.py` (`BlobRef` line 33)

## signal contract

### Emits
No new tags. No record change.

### Invariants
- `images` is non-empty only when the driver is `VisionCapable` AND a result carries an image ref.
- Sightless drivers and empty results keep `images == ()`.
- The golden master stays byte-identical.

## artifact contract

### Files modified
- `../substrate/src/substrate/topologies/session/__init__.py`

### Content assertions
- The file defines `_image_payloads` returning `tuple[str, ...]` of base64.
- The `respond` site at line ~793 attaches `images=images` via `ModelRequest(...)`.
- `VisionCapable` is in the `...adapters` import.

### Command exit codes
- `cd ../substrate && .venv/bin/python -m pytest tests/test_golden_master_18_360.py -q` returns 0.
- `cd ../substrate && .venv/bin/python -m mypy --strict src/substrate/topologies/session/__init__.py` returns 0.
- `cd ../substrate && .venv/bin/python -m ruff check src/substrate/topologies/session/__init__.py` returns 0, and `ruff format --check` on the same file returns 0.
- `cd ../substrate && .venv/bin/python -m pytest tests/test_tool_loop_topology.py -q` returns 0.

## observation contract

- `_image_payloads([{"ok": True, "output": {"$blob": "sha256:...", "bytes": n, "width": 1, "height": 1}}], root)` returns the base64 of the blob bytes.
- A result without the four keys, or with `ok: False`, contributes nothing.
- The golden master proves the record is unchanged (the images field is off-wire).

## done criteria

The session resolves image-bearing results to base64 and attaches them to the next `ModelRequest.images` when the driver is vision-capable; sightless drivers and empty results keep `images` empty; golden master byte-identical; mypy and ruff clean.

## notes

`ModelRequest.images` is off-wire (V1), so no record byte changes and the golden master holds. `BlobStore.get` verifies the content hash, so the resolved base64 is the stored pixels or a loud error. The `vision_capable()` probe cost matches `context_tokens`. Native tool-calling and harness-stream paths are deferred: they do not route through `ModelRequest` today, so image attachment on those paths is a later card.

## self-review checklist

- [ ] `_image_payloads` resolves blob bytes to base64 and skips non-image results.
- [ ] `respond` attaches `images` only for `VisionCapable` drivers.
- [ ] Sightless drivers and empty results keep `images == ()`.
- [ ] Golden master byte-identical; mypy and ruff clean.

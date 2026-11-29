# Sprint 547 — V4: the record holds the pixels

```yaml
---
id: 547
status: closed
status_note: 2026-11-29. test_read_image_stores_pixels_in_blob_not_inline added to tests/test_tool_loop_topology.py: builds a stdlib PNG, runs read_image through a real Runtime, asserts the record holds the four-field ref dict (no inline pixels), and BlobStore.get returns the original bytes. Graded by supervisor re-run: test_tool_loop_topology.py 21 passed, golden master 19 passed, ruff check + format clean.
phase: vision-tools
pass_kind: functional
depends_on: [545]
plan: process/planning/2026-11-28-vision-tools/PLAN-2026-11-29-vision-tools-r2.md
---
```

## scope

Add one test proving the image-tool convention: image bytes live in the record's blob store, the record's event stream holds only a `{"$blob", "bytes", "width", "height"}` ref dict, and a reader that resolves the ref gets the same immutable bytes the live run wrote. No new mechanism — the blob store is the mechanism. One verifiable property: a `read_image` run records a `ToolResult` whose output is the four-field ref dict (no image bytes inline), the blob file exists under `blobs/sha256/`, and `BlobStore.get` returns the original pixels byte-identical.

## scope — exact changes

One file: `../substrate/tests/test_tool_loop_topology.py`.

Add one async test at the end of the file, `test_read_image_stores_pixels_in_blob_not_inline`. Exact body:

```python
@pytest.mark.timeout(20)
async def test_read_image_stores_pixels_in_blob_not_inline(tmp_path):
    # vision-tools V4: image bytes go to the blob store; the record's ToolResult
    # holds only the ref dict. A 32x16 PNG is far under the 1568-px downscale bound
    # and under the blob threshold, so no downscale runs and the stored bytes are the
    # original bytes. Build the PNG with the stdlib so no image dependency is needed.
    import struct
    import zlib

    from substrate.record.blobstore import BlobStore
    from substrate.topologies.tool_loop.tools import FULL_SUITE
    from substrate.types import BlobRef

    def _chunk(tag: bytes, data: bytes) -> bytes:
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    def _png(w: int, h: int) -> bytes:
        ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
        raw = b"".join(b"\x00" + b"\xff\x00\x00" * w for _ in range(h))
        return (
            b"\x89PNG\r\n\x1a\n"
            + _chunk(b"IHDR", ihdr)
            + _chunk(b"IDAT", zlib.compress(raw))
            + _chunk(b"IEND", b"")
        )

    img = tmp_path / "r.png"
    img.write_bytes(_png(32, 16))

    result = await Runtime(tmp_path / "run").run(
        tool_loop_topology(
            tools=FULL_SUITE,
            deterministic=False,
            max_steps=4,
            script=[("read_image", [str(img)])],
        )
    )
    assert result.status == "finalised"

    raw = [e for e in read_record(tmp_path / "run") if e["kind"] == "ToolResult"][0]
    out = raw["payload"]["output"]
    # the record holds the ref dict, never the inline pixels
    assert set(out.keys()) == {"$blob", "bytes", "width", "height"}
    assert out["$blob"].startswith("sha256:")
    assert out["width"] == 32 and out["height"] == 16
    assert "PNG" not in str(out)

    # the pixels live in the blob store, hash-verified on read
    blob = BlobStore(tmp_path / "run").get(BlobRef(sha256=out["$blob"], bytes=out["bytes"]))
    assert blob == img.read_bytes()
```

The file already imports `Runtime`, `read_record`, `pytest`, and `tmp_path` fixtures at the top (`from substrate.api import Runtime, first_divergence, read_record`). `BlobStore`, `BlobRef`, `FULL_SUITE` are imported inside the test, matching the file's existing lazy-import style.

Do NOT touch any other test or source file. Do NOT change the `read_image` tool.

## prerequisites

- 545 (`read_image` exists and blobs the bytes).

## context_files

Read each before editing:
- `../substrate/tests/test_tool_loop_topology.py` (whole file, for the existing test style and imports)
- `../substrate/src/substrate/record/blobstore.py` (`BlobStore.get`, `BlobRef` shape)
- `../substrate/src/substrate/types.py` (`BlobRef`)

## signal contract

### Emits
No new tags. No record change.

### Invariants
- The record's `ToolResult.output` is the four-field ref dict; no image bytes inline.
- `BlobStore.get` returns the original bytes byte-identical.

## artifact contract

### Files modified
- `../substrate/tests/test_tool_loop_topology.py`

### Content assertions
- The file defines `test_read_image_stores_pixels_in_blob_not_inline`.
- The test asserts the four-field dict, `$blob` starting `sha256:`, dimensions, and byte-identical blob read-back.

### Command exit codes
- `cd ../substrate && .venv/bin/python -m pytest tests/test_tool_loop_topology.py -q` returns 0.
- `cd ../substrate && .venv/bin/python -m pytest tests/test_golden_master_18_360.py -q` returns 0.
- `cd ../substrate && .venv/bin/python -m ruff check tests/test_tool_loop_topology.py` returns 0, and `ruff format --check` on the same file returns 0.

## observation contract

- The test itself is the observation: it runs `read_image` through a real `Runtime`, reads the raw record, and asserts the ref dict and the blob round-trip.

## done criteria

The test proves image bytes are blob-stored and the record holds only the ref; the full tool-loop test file passes; golden master byte-identical; ruff clean.

## notes

The `read_image` ToolResult output is small (the ref dict), so the record's own blob-offload does not touch it — the `$blob` field is data the model and V6 read, not a record Claim Check. The `set(out.keys()) == {...}` assertion pins the exact field set so a future change that inlines bytes fails loudly.

## self-review checklist

- [ ] The test runs `read_image` through a real run and reads the raw record.
- [ ] It asserts the four-field ref dict and byte-identical blob read-back.
- [ ] Golden master byte-identical; ruff clean.

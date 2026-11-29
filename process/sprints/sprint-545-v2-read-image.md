# Sprint 545 — V2: read_image(path)

```yaml
---
id: 545
status: closed
status_note: 2026-11-29. read_image tool added to tools.py: TOOL_NAME_READ_IMAGE constant + TOOL_NAMES entry, _read_image() probing with sips, downscaling to 1568px long edge via sips -Z, blob-storing via current_record_root()+BlobStore.put, returning {"$blob","bytes","width","height"}. Registered in full_suite and _TOOL_SCHEMAS. Graded by supervisor re-run: golden master 19 passed, mypy --strict clean, ruff clean. Live probe outside a run raises the typed "no active run record" RuntimeError.
phase: vision-tools
pass_kind: functional
depends_on: [544]
plan: process/planning/2026-11-28-vision-tools/PLAN-2026-11-29-vision-tools-r2.md
---
```

## scope

Add a `read_image` tool to the substrate tool suite in `../substrate/src/substrate/topologies/tool_loop/tools.py`. The tool reads an image file, rejects anything that is not an image, downscales it with `sips` so the long edge is at most 1,568 px, writes the bytes to the run's blob store, and returns `{"$blob": "sha256:<hex>", "bytes": n, "width": w, "height": h}`. READ-ONLY class, `deterministic=False`. One verifiable property: `read_image` on a PNG returns a dict whose `$blob` starts with `sha256:` and whose `width`/`height` match the downscaled image, and the blob file exists under the run's `blobs/sha256/` tree.

## scope — exact changes

All in `../substrate/src/substrate/topologies/tool_loop/tools.py`.

1. Add a `TOOL_NAME_READ_IMAGE` constant near the other `TOOL_NAME_*` constants (lines 54–79): `TOOL_NAME_READ_IMAGE: Final[str] = "read_image"`. Add it to the `TOOL_NAMES` frozenset (line 81).
2. Add a `_read_image(root: Path, a: list[Any]) -> dict[str, Any]` function beside `_read_file` (line ~208). It must:
   - Resolve the path with `_resolve(root, a[0])` (the workspace-root helper already in the file).
   - Identify the image with `sips`: run `sips -g pixelWidth -g pixelHeight <path>` via `subprocess.run` (capture output, `check=False`). If the command exits non-zero or the output has no `pixelWidth`/`pixelHeight`, raise `ValueError(f"read_image: {path} is not an image (sips could not read it)")`.
   - Downscale with `sips -Z 1568 <path> --out <tmp>` into a temp file (use `tempfile.NamedTemporaryFile(suffix=".png", delete=False)`). `sips -Z 1568` resamples so the longest edge is at most 1568 px, keeping aspect ratio. Run the downscale only if either dimension exceeds 1568; otherwise copy the original bytes. Use `subprocess.run(..., check=True)`.
   - Read the downscaled bytes and the final dimensions (re-run `sips -g` on the temp file, or read them from the first probe if no downscale happened).
   - Write the bytes to the blob store: `from ...kernel.runtime import current_record_root` and `from ...record.blobstore import BlobStore`. Call `root = current_record_root()`; if `root is None`, raise `RuntimeError("read_image: no active run record (the tool runs outside a run)")`. Then `ref = BlobStore(root).put(bytes)`. `ref` is a `BlobRef` with `.sha256` (e.g. `"sha256:<hex>"`) and `.bytes` (int).
   - Return `{"$blob": ref.sha256, "bytes": ref.bytes, "width": w, "height": h}`.
   - Clean up the temp file (unlink it in a `finally`).
3. Register the tool in `full_suite` (line ~659): add a `"read_image": Tool(TOOL_NAME_READ_IMAGE, "read_image(path) -> {\"$blob\": ..., \"bytes\": n, \"width\": w, \"height\": h}", False, partial(_read_image, r))` entry beside `"read_file"`. The describe string must be one line.
4. Add a schema entry to `_TOOL_SCHEMAS` (line ~755) so native tool-calling sees it: `"read_image": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}`.

Do NOT touch any other file. Do NOT change `read_file`, `web_fetch`, or any existing tool.

## prerequisites

- 544 (ModelRequest carries images).

## context_files

Read each before editing:
- `../substrate/src/substrate/topologies/tool_loop/tools.py` (whole file: the `TOOL_NAME_*` constants, `TOOL_NAMES`, `_read_file` for the path/error shape, `full_suite`, `_TOOL_SCHEMAS`, `Tool` NamedTuple)
- `../substrate/src/substrate/kernel/runtime.py` lines 134–144 (`current_record_root`)
- `../substrate/src/substrate/record/blobstore.py` (the `BlobStore` class and its `put` method)

## signal contract

### Emits
No new tags. No record change.

### Invariants
- `read_image` is READ-ONLY, `deterministic=False`.
- The returned dict carries `$blob` (sha256 string), `bytes` (int), `width`, `height`.
- Image bytes go to the blob store; they are never inlined in the tool result.

## artifact contract

### Files modified
- `../substrate/src/substrate/topologies/tool_loop/tools.py`

### Content assertions
- `tools.py` defines `TOOL_NAME_READ_IMAGE` and `_read_image`.
- `full_suite` registers `"read_image"`.
- `_TOOL_SCHEMAS` has a `"read_image"` entry with `path` required.

### Command exit codes
- `cd ../substrate && .venv/bin/python -m pytest tests/test_golden_master_18_360.py -q` returns 0.
- `cd ../substrate && .venv/bin/python -m mypy --strict src/substrate/topologies/tool_loop/tools.py` returns 0.
- `cd ../substrate && .venv/bin/python -m ruff check src/substrate/topologies/tool_loop/tools.py` returns 0, and `ruff format --check` on the same file returns 0.

## observation contract

- Build a small PNG (e.g. 200x100) with the Python stdlib, run `FULL_SUITE["read_image"].run([path])` outside a run: it must raise the typed "no active run record" error.
- Inside a run (or a temp run via `Runtime`), the tool returns a dict with `$blob` starting `sha256:`, `bytes > 0`, and `width`/`height` matching the image.

## done criteria

`read_image` reads, validates, downscales, blob-stores, and returns the ref dict; the tool is registered and schema'd; golden master byte-identical; mypy and ruff clean.

## notes

The blob-store seam is `current_record_root()` + `BlobStore(...).put(...)`. `sips -Z 1568` is the downscale; it resamples the long edge to at most 1568 px. The temp file must be cleaned up. Errors are typed `ValueError`/`RuntimeError`, which the tool loop turns into `ToolResult(ok=False)`.

## self-review checklist

- [ ] The tool resolves the path, rejects non-images, downscales, and blobs the bytes.
- [ ] The returned dict has the four fields; `$blob` is a sha256 string.
- [ ] Registered in `full_suite` and `_TOOL_SCHEMAS`.
- [ ] Golden master byte-identical; mypy and ruff clean.

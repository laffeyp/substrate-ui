# Sprint 546 — V3: fetch_url_image(url)

```yaml
---
id: 546
status: closed
status_note: 2026-11-29. fetch_url_image tool added to tools.py: TOOL_NAME_FETCH_URL_IMAGE constant + TOOL_NAMES entry, _fetch_url_image() rendering a URL with headless Chrome (--headless, --headless=new retry), capturing to a temp PNG, then reusing _read_image for probe+downscale+blob. Registered in full_suite and _TOOL_SCHEMAS. Graded by supervisor re-run: golden master 19 passed, mypy --strict clean, ruff clean.
phase: vision-tools
pass_kind: functional
depends_on: [545]
plan: process/planning/2026-11-28-vision-tools/PLAN-2026-11-29-vision-tools-r2.md
---
```

## scope

Add a `fetch_url_image` tool to the substrate tool suite in `../substrate/src/substrate/topologies/tool_loop/tools.py`. The tool renders a URL with headless Chrome (`/Applications/Google Chrome.app`), captures it to a PNG, then runs the same downscale-and-blob pipeline as `read_image` (sprint 545), returning the same `{"$blob", "bytes", "width", "height"}` dict. READ-ONLY class, `deterministic=False`. Errors are observations: a missing Chrome or a failed capture raises a typed error the tool loop turns into `ToolResult(ok=False)`. One verifiable property: `fetch_url_image("https://example.com")` returns a dict whose `$blob` starts `sha256:` and whose `width`/`height` match the capture, with the blob under the run's `blobs/sha256/` tree.

## scope — exact changes

All in `../substrate/src/substrate/topologies/tool_loop/tools.py`.

1. Add `TOOL_NAME_FETCH_URL_IMAGE: Final[str] = "fetch_url_image"` beside the other `TOOL_NAME_*` constants (lines 54–79). Add it to the `TOOL_NAMES` frozenset (line 81).

2. Add `def _fetch_url_image(root: Path, a: list[Any]) -> dict[str, Any]:` beside `_read_image` (line ~246). It must:
   - Take `url = str(a[0])`; reject any URL whose scheme is not `http`/`https` with `ValueError(f"fetch_url_image takes an http(s) URL, not {url!r}")`.
   - Find Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`. If it does not exist, raise `RuntimeError("fetch_url_image: Google Chrome not found at /Applications/Google Chrome.app")`.
   - Capture to a temp PNG: `tempfile.mkstemp(suffix=".png")`, `os.close(fd)`, then `subprocess.run([chrome, "--headless", "--disable-gpu", "--screenshot=" + tmp, "--window-size=1440,900", url], check=True, capture_output=True, timeout=60)`. Note `--headless` (the new headless mode; if it fails, fall back to `--headless=new` — try `--headless` first, then `--headless=new` on a non-zero exit).
   - Route the captured PNG through the same probe → downscale → blob logic `_read_image` uses. The simplest correct form: call `_read_image(root, [tmp])` to get the ref dict (it probes, downscales, blobs, and returns the four fields), then `os.unlink(tmp)` in a `finally`. Reuse the function, do not duplicate its body.
   - Return whatever `_read_image` returns.

3. Register in `full_suite` (line ~745), beside the `read_image` entry:
   `"fetch_url_image": Tool(TOOL_NAME_FETCH_URL_IMAGE, 'fetch_url_image(url) -> {"$blob": ..., "bytes": n, "width": w, "height": h}', False, partial(_fetch_url_image, r)),`
   One-line describe string.

4. Add a schema to `_TOOL_SCHEMAS` (line ~854):
   `"fetch_url_image": {"type": "object", "properties": {"url": {"type": "string"}}, "required": ["url"]},`

Do NOT touch any other file. Do NOT change `read_image`, `web_fetch`, or any existing tool.

## prerequisites

- 545 (`read_image` exists; `_read_image` is the reuse target).

## context_files

Read each before editing:
- `../substrate/src/substrate/topologies/tool_loop/tools.py` (`_read_image` at line 246, `TOOL_NAME_*` constants, `TOOL_NAMES`, `full_suite`, `_TOOL_SCHEMAS`)
- `../substrate/src/substrate/kernel/runtime.py` lines 134–144 (`current_record_root`)

## signal contract

### Emits
No new tags. No record change.

### Invariants
- `fetch_url_image` is READ-ONLY, `deterministic=False`.
- It returns the same four-field dict as `read_image`.
- A missing Chrome or failed capture is a typed error, not a crash.

## artifact contract

### Files modified
- `../substrate/src/substrate/topologies/tool_loop/tools.py`

### Content assertions
- `tools.py` defines `TOOL_NAME_FETCH_URL_IMAGE` and `_fetch_url_image`.
- `full_suite` registers `"fetch_url_image"`.
- `_TOOL_SCHEMAS` has a `"fetch_url_image"` entry with `url` required.

### Command exit codes
- `cd ../substrate && .venv/bin/python -m pytest tests/test_golden_master_18_360.py -q` returns 0.
- `cd ../substrate && .venv/bin/python -m mypy --strict src/substrate/topologies/tool_loop/tools.py` returns 0.
- `cd ../substrate && .venv/bin/python -m ruff check src/substrate/topologies/tool_loop/tools.py` returns 0, and `ruff format --check` on the same file returns 0.

## observation contract

- `FULL_SUITE["fetch_url_image"].run(["https://example.com"])` outside a run raises the typed "no active run record" error (from `_read_image`'s blob step), proving the pipeline reached the blob write.
- With Chrome present, the capture step produces a PNG (verify the temp file exists and is non-empty before `_read_image` runs).

## done criteria

`fetch_url_image` renders a URL to a PNG, reuses `_read_image` for the downscale-and-blob step, returns the ref dict; registered and schema'd; golden master byte-identical; mypy and ruff clean.

## notes

Chrome's headless mode is `--headless` in recent Chrome (the old `--headless=old` vs `--headless=new` split merged); if the first run exits non-zero, retry once with `--headless=new`. `--screenshot=<path>` writes a PNG at the path. The `--window-size=1440,900` sets the viewport. The temp file is removed in a `finally`. Reuse `_read_image` by calling it directly with the temp path — it already probes, downscales, and blobs.

## self-review checklist

- [ ] The tool validates the URL, finds Chrome, captures, and reuses `_read_image`.
- [ ] The returned dict has the four fields; `$blob` is a sha256 string.
- [ ] Registered in `full_suite` and `_TOOL_SCHEMAS`.
- [ ] Golden master byte-identical; mypy and ruff clean.

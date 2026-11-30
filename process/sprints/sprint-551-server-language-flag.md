# Sprint 551 — the server reads the flag and gates the view

```yaml
---
id: 551
status: active
phase: language-kill-switch
pass_kind: functional
depends_on: [550]
plan: process/planning/2026-11-29-record-read-stalls/RESEARCH-2026-11-29-language-kill-switch.md
---
```

## scope

One file: `server.py` (substrate-ui). Three edits. First, the PATCH endpoint accepts a `language` boolean and writes it through `SessionRegistry.set_language` (added in sprint 550). Second, `_build_session_topology_from_manifest` passes `language=manifest.language` instead of the hardcoded `language=True`. Third, `_session_language` gates on the flag: when `manifest.language` is False, it answers the empty view without touching the record. This is the read-face gate and the write-face consumer together.

## exact edits — `server.py`

1. **PATCH accepts `language`.** In `_session_patch` (near line 6471), add `"language"` to the `_PATCHABLE` set literal. Then, after the `if "guidance" in body:` block (ends near line 6583), add:

```python
        if "language" in body:
            # Sprint 551 (language kill switch): on/off the language module. False stops the
            # per-turn LanguageProfile write and the /language view; the next turn's topology
            # build reads manifest.language. Frames already on the record stay.
            lang = body["language"]
            if not isinstance(lang, bool):
                self._error(400, "language must be a boolean")
                return
            updated = self.app.registry.set_language(session_id, lang)
```

2. **Read the flag.** In `_build_session_topology_from_manifest`, replace the line:

```python
        # Kernel K310-K311 (vocabulary v0.11 § W): each turn's language is measured before it
        # returns, and LanguageProfile / LanguageDrift land on the record.
        language=True,
```

with:

```python
        # Kernel K310-K311 (vocabulary v0.11 § W): each turn's language is measured before it
        # returns, and LanguageProfile / LanguageDrift land on the record. Sprint 551: the
        # manifest flag, so the kill switch reaches the next turn's topology.
        language=manifest.language,
```

3. **Gate the view.** In `_session_language` (near line 5910), after the `if manifest is None:` block and its `_error(404, ...)` + `return` (near line 5920), add:

```python
        if not manifest.language:
            # Sprint 551: the language module is off. Answer the empty view without reading or
            # profiling the record — this is the read-face gate that stops a stalled app.
            self._json(
                {
                    "lines": [],
                    "lanes": {},
                    "shifts": [],
                    "changes": [],
                    "last_seq": -1,
                }
            )
            return
```

The empty-view shape matches the one already in the `if size < 0:` branch below it.

Do NOT touch any other file. Do NOT change `language_view`, `language_lines`, or the kernel.

## prerequisites

- 550 (`SessionManifest.language` and `SessionRegistry.set_language` exist in the kernel).

## context_files

- `server.py` (the three sites: `_session_patch` near 6451, `_build_session_topology_from_manifest` near 894, `_session_language` near 5910)
- `../substrate/src/substrate/topologies/session_registry.py` (the `set_language` setter and `SessionManifest.language` from sprint 550, to confirm the names)

## signal contract

### Emits
No new tags. No record change.

### Invariants
- `language` defaults `True` on the manifest; a session with no flag set keeps measuring.
- When off, `/language` answers empty in constant time; when on, it computes as today.
- The next turn's topology reads the flag.

## artifact contract

### Files modified
- `server.py`

### Content assertions
- `_PATCHABLE` contains `"language"`.
- `_session_patch` handles `"language"` and calls `registry.set_language`.
- `_build_session_topology_from_manifest` passes `language=manifest.language`.
- `_session_language` returns the empty view when `not manifest.language`.

### Command exit codes
- `cd ../substrate-ui && npm run test:py -q` returns 0 (pytest on server.py's tests). Report the tail.
- `cd ../substrate-ui && uv run --project ../substrate ruff check server.py` returns 0.
- `cd ../substrate-ui && uv run --project ../substrate ruff format --check server.py` returns 0.

## observation contract

- A session whose manifest has `language: false` gets an empty `/language` body `{"lines":[],"lanes":{},"shifts":[],"changes":[],"last_seq":-1}`.
- The same session still accepts turns; the topology build does not raise on `manifest.language`.

## done criteria

The server reads the manifest flag, gates `/language` on it, and accepts `language` on PATCH; pytest, ruff check and format all clean.

## notes

`manifest` in `_build_session_topology_from_manifest` is typed `Any`, but it is a `SessionManifest` at runtime; `manifest.language` resolves. `set_language` writes through `_update_manifest`, so the in-memory dict and `manifest.json` both change atomically, and the next turn's topology build reads the new value.

# Sprint 550 — SessionManifest gains a language flag (kernel)

```yaml
---
id: 550
status: active
phase: language-kill-switch
pass_kind: functional
depends_on: []
plan: process/planning/2026-11-29-record-read-stalls/RESEARCH-2026-11-29-language-kill-switch.md
---
```

## scope

Add a `language: bool = True` field to `SessionManifest` in `../substrate/src/substrate/topologies/session_registry.py`, serialize it, and add a `set_language` setter through the manifest store and the `SessionRegistry` facade. This is the write-face flag: server.py will read it instead of the hardcoded `language=True`, and the next turn's topology build reads the manifest fresh. One file. No behavior change while the field is `True`.

## exact edits — `../substrate/src/substrate/topologies/session_registry.py`

1. **Field.** In `class SessionManifest(Struct, frozen=True)`, after the line `    continued_session: str | None = None` (near line 184), add:

```python
    # Sprint 550 (language kill switch): whether the language module measures this session.
    # True by default; False stops the per-turn LanguageProfile write and the /language view.
    language: bool = True
```

2. **Serialize.** In `_manifest_to_dict` (near line 2022), add to the returned dict, right after the `Control.HANDOFF: m.handoff,` line:

```python
        "language": m.language,
```

3. **Deserialize.** In `_manifest_from_dict` (near line 2063), in the `SessionManifest(...)` call, add after the `handoff=...` line (before `continued_session=...`):

```python
        language=bool(d.get("language", True)),
```

4. **Setter.** In `_SessionManifestStore` (the store class whose methods include `set_bundle` and `set_controls`), add a method after `set_controls` (near line 882):

```python
    def set_language(self, session_id: str, language: bool) -> SessionManifest:
        """Sprint 550: toggle the language module for a session. The next turn's topology build
        reads `manifest.language` (substrate-ui server.py passes it to session_topology), so a
        mid-session flip reaches the next turn. Raises KeyError on unknown session_id."""
        reg = self._reg
        if session_id not in reg._manifests:
            raise KeyError(f"unknown session_id {session_id!r}")
        return reg._update_manifest(session_id, language=language)
```

5. **Facade.** In `class SessionRegistry`, in the manifest-store delegation block (near line 1516, where `set_tools` … `set_driver` delegate to `self._store`), add after the `set_controls` delegation:

```python
    def set_language(self, session_id: str, language: bool) -> SessionManifest:
        return self._store.set_language(session_id, language)
```

Do NOT touch any other file. Do NOT change `SessionConfig` (config.py has its own `language` field — leave it).

## prerequisites

none

## context_files

- `../substrate/src/substrate/topologies/session_registry.py` (whole file: the `SessionManifest` class, `_manifest_to_dict`, `_manifest_from_dict`, `_replace`, `_SessionManifestStore`, the `SessionRegistry` facade delegation block, `_update_manifest`)

## signal contract

### Emits
No new tags. No record change.

### Invariants
- `language` defaults `True`; every existing manifest parses unchanged.
- `set_language` writes through `_update_manifest`, so the in-memory dict and `manifest.json` both update atomically.

## artifact contract

### Files modified
- `../substrate/src/substrate/topologies/session_registry.py`

### Content assertions
- `SessionManifest` defines `language: bool = True`.
- `_manifest_to_dict` emits `"language"`; `_manifest_from_dict` reads it with default `True`.
- `SessionRegistry.set_language` and `_SessionManifestStore.set_language` exist.

### Command exit codes
- `cd ../substrate && .venv/bin/python -m pytest tests/test_session_registry_first_turn_uses_run.py -q` returns 0 (or skip if the file is absent; report what ran).
- `cd ../substrate && .venv/bin/python -m pytest tests/test_golden_master_18_360.py -q` returns 0.
- `cd ../substrate && .venv/bin/python -m mypy --strict src/substrate/topologies/session_registry.py` returns 0.
- `cd ../substrate && .venv/bin/python -m ruff check src/substrate/topologies/session_registry.py` returns 0, and `ruff format --check` on the same file returns 0.

## observation contract

- A quick probe: `from substrate.topologies.session_registry import SessionManifest; m = SessionManifest(session_id="s", name=None, created_at=0.0, driver="deterministic", workspace="w", workspace_shape="flat", record_root="r", status="parked", bundle=None, seed="s")` builds, and `m.language is True`.

## done criteria

`SessionManifest.language` exists, defaults True, serializes and round-trips, and is settable through the registry facade; golden master byte-identical; mypy and ruff clean.

## notes

`_replace` and `_update_manifest` are generic — they rebuild the manifest from `_manifest_to_dict`, so adding the field to the two dict functions is enough; no change to `_update_manifest` itself. Old `manifest.json` files lack the key; `d.get("language", True)` keeps them defaulting on.

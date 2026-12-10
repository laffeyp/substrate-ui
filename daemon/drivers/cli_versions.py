# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""CLI model versions: the live and curated version tree, and the argv a CLI driver runs."""

from __future__ import annotations

import subprocess
import time
from typing import TYPE_CHECKING, Any

from daemon.drivers.cli_adapters import KNOWN_CLI_ADAPTERS

if TYPE_CHECKING:
    from daemon.app_state import App


def _resolve_pin(entry: dict[str, Any], version: str | None) -> dict[str, Any] | None:
    """The pin dict (with `flag`) in a CLI catalog's family tree, or None when nothing matches.

    `version` is None (the default family's default_pin), a family id (that family's default_pin)
    or a pin id (that pin, searched across every family).
    """
    families = entry.get("versions") or []

    def _pin_by_id(family: dict[str, Any], pin_id: str) -> dict[str, Any] | None:
        return next((p for p in (family.get("pins") or []) if p.get("id") == pin_id), None)

    def _family_default(family: dict[str, Any]) -> dict[str, Any] | None:
        return _pin_by_id(family, family.get("default_pin", ""))

    if version is None:
        default_family_id = entry.get("default_family")
        family = next((f for f in families if f.get("id") == default_family_id), None)
        return _family_default(family) if family else None
    for family in families:
        if family.get("id") == version:
            return _family_default(family)
        pin = _pin_by_id(family, version)
        if pin is not None:
            return pin
    return None


# Cache for per-CLI version lists. The `/api/models` handler asks probe_cli_versions(name) for
# each installed CLI; the result is cached per process for this many seconds. Restarting the
# daemon refreshes the picker at once.
_VERSION_CACHE_TTL_S = 300.0


def _parse_cursor_agent_list_models(text: str) -> dict[str, Any] | None:
    """Parse `cursor-agent --list-models`: one id per line, `<id>[ (default)]`. Lines that do not
    look like a slug are dropped and the ids grouped by family, the segment before the first dash.
    Returns None on empty or unparseable output; the caller falls back to curated.
    """
    if not text:
        return None
    ids: list[str] = []
    default: str | None = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        # A model line is `<id>`, `<id> (default)` or `<id> - <Label>`. Any other line is a
        # heading, such as "Available models" with no colon, which would be taken as a model id
        # and sent as `--model Available`.
        parts = line.split()
        head = parts[0]
        if not head[0].isalpha() or head.endswith(":"):
            continue
        if len(parts) > 1 and parts[1] not in ("-", "(default)"):
            continue
        ids.append(head)
        if "(default)" in line and default is None:
            default = head
    if not ids:
        return None
    # Group by family: the segment before the first dash.
    families: dict[str, list[str]] = {}

    def _family_key(mid: str) -> str:
        parts = mid.split("-")
        if not parts:
            return mid
        return parts[0]

    for mid in ids:
        families.setdefault(_family_key(mid), []).append(mid)
    fam_list = []
    for key, pins in families.items():
        fam_list.append(
            {
                "id": key,
                "label": key.capitalize(),
                "default_pin": pins[0],
                "pins": [{"id": p, "label": p, "flag": ["--model", p]} for p in pins],
            }
        )
    return {
        "families": fam_list,
        "default_family": fam_list[0]["id"] if fam_list else None,
        "source": "live",
        "default_pin_id": default,
    }


def probe_cli_versions(app: App, name: str) -> dict[str, Any]:
    """The version tree for one CLI: live-probed when the catalog entry names a `list_command` the
    CLI accepts, else the curated fallback with source="curated". Cached per process for
    _VERSION_CACHE_TTL_S seconds."""
    now = time.monotonic()
    cached_at = app.version_cache_at.get(name, 0.0)
    if now - cached_at < _VERSION_CACHE_TTL_S and name in app.version_cache:
        return app.version_cache[name]
    entry = KNOWN_CLI_ADAPTERS.get(name) or {}
    curated_families = entry.get("versions") or []
    curated_default_family = entry.get("default_family")
    curated = {
        "families": [
            {
                "id": f["id"],
                "label": f["label"],
                "default_pin": f.get("default_pin"),
                "pins": [
                    # Keep `flag` so _resolve_pin can build the argv from this tree without
                    # going back to KNOWN_CLI_ADAPTERS.
                    {"id": p["id"], "label": p["label"], "flag": p.get("flag") or []}
                    for p in (f.get("pins") or [])
                ],
            }
            for f in curated_families
        ],
        "default_family": curated_default_family,
        "source": "curated",
    }
    list_cmd = entry.get("list_command")
    if isinstance(list_cmd, list) and list_cmd:
        try:
            proc = subprocess.run(  # noqa: S603 — operator-configured CLI probe
                list_cmd, capture_output=True, text=True, timeout=6.0
            )
            if proc.returncode == 0 and proc.stdout.strip():
                parsed = None
                if name == "cursor-agent":
                    parsed = _parse_cursor_agent_list_models(proc.stdout)
                if parsed and parsed.get("families"):
                    app.version_cache[name] = parsed
                    app.version_cache_at[name] = now
                    return parsed
        except (OSError, subprocess.SubprocessError):
            pass  # fall through to curated
    app.version_cache[name] = curated
    app.version_cache_at[name] = now
    return curated


def cache_layout_refusal(driver: str, params: dict[str, Any] | None) -> str | None:
    """The reason a request is refused, or None. `driver_params.cache_layout` puts every
    session-stable text on the system channel, so only a driver whose profile names a system flag
    can take it."""
    if not params or not params.get("cache_layout"):
        return None
    if (KNOWN_CLI_ADAPTERS.get(driver) or {}).get("system_flag"):
        return None
    return (
        f"driver_params.cache_layout needs a driver with a system channel flag; {driver!r} has none"
    )


def cli_command(app: App, name: str, version: str | None = None) -> list[str] | None:
    """Argv for a CLI adapter: the base command, the profile's `isolation_flags`, then the flag of
    the pin `version` selects (a family or a pin id). The pin comes from the version tree of
    probe_cli_versions, the tree the picker rendered, so a live-listed pin id resolves. No
    pin gives the base command and isolation flags only; an unknown adapter gives None.
    """
    entry = KNOWN_CLI_ADAPTERS.get(name)
    if entry is None:
        return None
    cmd = list(entry["command"]) + list(entry.get("isolation_flags") or [])
    tree = probe_cli_versions(app, name)
    # `_resolve_pin` takes any tree whose families carry pins with `id` and `flag`; the curated
    # and the live tree both do.
    pin = _resolve_pin(
        {"versions": tree.get("families", []), "default_family": tree.get("default_family")},
        version,
    )
    if pin is None:
        return cmd
    flag = pin.get("flag") or []
    return cmd + list(flag)


def effort_argv(name: str, level: str, cmd: list[str]) -> list[str]:
    if level == "off":
        return cmd
    if name == "claude":
        return cmd + ["--effort", level]
    if name == "codex":
        return cmd + ["-c", f"model_reasoning_effort={level}"]
    if name == "cursor-agent":
        try:
            at = cmd.index("--model")
        except ValueError:
            return cmd
        if at + 1 >= len(cmd):
            return cmd
        rewritten = list(cmd)
        rewritten[at + 1] = f"{rewritten[at + 1]}[effort={level}]"
        return rewritten
    return cmd

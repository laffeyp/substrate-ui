# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fills the templates of the bundle wizard.

`{{ slot }}` gives the slot's value, and `{% if slot %}…{% endif %}` keeps its body when the slot
has one. A slot with no value is empty, and one condition inside another is refused. The header of a
template declares its slots, which the wizard asks for.
"""

from __future__ import annotations

import re
from typing import Any

from topologies.session.prompt_assembly.guidance_bundles.exceptions import TemplateError

_SLOT_PATTERN = re.compile(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")
_IF_PATTERN = re.compile(
    r"\{%\s*if\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*%\}(.*?)\{%\s*endif\s*%\}",
    re.DOTALL,
)


def _is_given(value: object) -> bool:
    return value.strip() != "" if isinstance(value, str) else bool(value)


def render(template: str, values: dict[str, Any]) -> str:
    def kept_body(condition: re.Match[str]) -> str:
        slot, body = condition.groups()
        if "{% if" in body:
            raise TemplateError("nested {% if %} not supported; flatten the template")
        return body if _is_given(values.get(slot)) else ""

    def slot_text(reference: re.Match[str]) -> str:
        value = values.get(reference.group(1))
        return "" if value is None else str(value)

    if "{% if" in template:
        template = _IF_PATTERN.sub(kept_body, template)
    return _SLOT_PATTERN.sub(slot_text, template)


def parse_template_header(source: str) -> tuple[dict[str, Any], str]:
    stripped = source.lstrip()
    if not stripped.startswith("---"):
        raise TemplateError("template missing YAML `slots:` header block")
    lines = stripped.splitlines(keepends=True)
    end_index = None
    for index, line in enumerate(lines[1:], start=1):
        if line.strip() == "---":
            end_index = index
            break
    if end_index is None:
        raise TemplateError("template YAML header not closed with `---`")
    header_text = "".join(lines[1:end_index])
    body = "".join(lines[end_index + 1 :])
    slots = _parse_slots_yaml(header_text)
    return {"slots": slots}, body


def _parse_slots_yaml(text: str) -> list[dict[str, Any]]:
    slots: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for raw_line in text.splitlines():
        line = raw_line.rstrip()
        if not line.strip() or line.strip().startswith("#"):
            continue
        if line.startswith("slots:"):
            continue
        if line.startswith("  - "):
            if current is not None:
                slots.append(current)
            current = {}
            key, _, value = line[4:].partition(":")
            current[key.strip()] = value.strip().strip('"')
        elif line.startswith("    ") and current is not None:
            key, _, value = line[4:].partition(":")
            key = key.strip()
            value = value.strip()
            if value.startswith("[") and value.endswith("]"):
                current[key] = [v.strip().strip('"') for v in value[1:-1].split(",") if v.strip()]
            else:
                current[key] = value.strip('"')
    if current is not None:
        slots.append(current)
    return slots


__all__ = ["parse_template_header", "render"]

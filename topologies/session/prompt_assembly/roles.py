# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Finds the prompt of a role, in the repository, in the user's folder, then among the shipped ones.

A layer holds a role as `<role>.md`, or as a folder `<role>/` whose `*.md` files are joined in the
order of their names. A layer that holds both is refused, because neither is the one that is meant.
"""

from __future__ import annotations

from importlib.resources import files
from pathlib import Path

from substrate import RegistrationError, substrate_home
from topologies.session.prompt_assembly.resource_names import check_path_component


def shipped_prompts_dir() -> Path:
    return Path(str(files("topologies.session.prompt_assembly").joinpath("role_prompts")))


def _layers(repo_root: Path | None) -> list[Path]:
    layers = [substrate_home() / "prompts", shipped_prompts_dir()]
    if repo_root is not None:
        layers.insert(0, repo_root / ".substrate" / "prompts")
    return layers


def _joined_files(folder: Path) -> str:
    return "\n\n".join(
        path.read_text(encoding="utf-8").rstrip("\n") for path in sorted(folder.glob("*.md"))
    )


def _resolve_at_layer(base: Path, role: str) -> tuple[str, Path] | None:
    file_path = base / f"{role}.md"
    folder_path = base / role
    has_file = file_path.is_file()
    has_folder = folder_path.is_dir()
    if has_file and has_folder:
        raise RegistrationError(
            f"role {role!r}: both {file_path} and {folder_path}/ exist at the same "
            f"layer; pick one (rename or remove) — the resolver refuses to guess."
        )
    if has_file:
        return file_path.read_text(encoding="utf-8"), file_path
    if has_folder:
        return _joined_files(folder_path), folder_path
    return None


def resolve_role_prompt_with_source(
    role: str, *, repo_root: Path | None = None
) -> tuple[str, Path]:
    check_path_component("role", role)
    for layer in _layers(repo_root):
        found = _resolve_at_layer(layer, role)
        if found is not None:
            return found
    raise RegistrationError(
        f"no role prompt found for --role {role!r}. Looked in: "
        f"<repo>/.substrate/prompts/, ~/.substrate/prompts/, "
        f"{shipped_prompts_dir()}/. Ship a {role}.md at one of these layers."
    )


def resolve_role_prompt(role: str, *, repo_root: Path | None = None) -> str:
    text, _source = resolve_role_prompt_with_source(role, repo_root=repo_root)
    return text


__all__ = ["resolve_role_prompt", "resolve_role_prompt_with_source", "shipped_prompts_dir"]

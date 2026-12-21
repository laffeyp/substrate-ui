# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `bundle` verb and its subverbs."""

from __future__ import annotations

import os
import subprocess
from importlib.resources import files
from pathlib import Path
from typing import Any

import click

from command_line.console import EXIT_CONFIG, console
from substrate import substrate_home
from topologies.session.prompt_assembly.guidance_bundles.template import (
    parse_template_header,
    render,
)

_BUNDLE_TEMPLATE_TOML = """# bundle.toml — see the tech spec for slot semantics.

name = "{name}"
description = ""
schema_version = 1
extends = []

[tools]
enabled = []
"""

_BUNDLE_SLOTS = ("methodology.md", "style.md", "per-turn.md")
_BUNDLE_FILES = ("bundle.toml", *_BUNDLE_SLOTS)


def _bundles_root() -> Path:
    return substrate_home() / "bundles"


def _existing_bundle(name: str) -> Path:
    folder = _bundles_root() / name
    if not folder.exists():
        console.print(f"[bundle] no bundle named {name!r} at {folder}")
        raise SystemExit(EXIT_CONFIG)
    return folder


@click.group(
    "bundle",
    help="Bundle scaffolding subverbs: `create`, `ls`, `show`, `edit`.\n\n"
    "Piece H ships `bundles.py` with the real loader; these "
    "subverbs are CLI-side filesystem operations only. `create` writes a "
    "valid directory skeleton the piece-H loader will accept.",
)
def bundle_group() -> None:
    pass


@bundle_group.command(
    "create",
    help="Scaffold `~/.substrate/bundles/<name>/`.\n\n"
    "Bare: writes empty slot files (methodology.md, style.md, "
    "per-turn.md) + bundle.toml + corpus/. "
    "--wizard[=<template>]: walks the named template's slots via "
    "click.prompt, interpolates the answers, writes the rendered "
    "bundle.toml + prose files.",
)
@click.argument("name")
@click.option(
    "--wizard",
    "template",
    default=None,
    is_flag=False,
    flag_value="default",
    help="Fill the bundle by walking a template. Bare --wizard uses `default`; "
    "--wizard=<name> picks a specific shipped template.",
)
def bundle_create(name: str, template: str | None) -> None:
    folder = _bundles_root() / name
    if folder.exists():
        console.print(f"[bundle] {folder} already exists")
        raise SystemExit(EXIT_CONFIG)
    (folder / "corpus").mkdir(parents=True)
    if template is None:
        _write_empty_bundle(folder, name)
        console.print(f"[bundle] scaffolded {folder}")
        return
    slots, body = _read_template(template)
    answers = {"name": name} | {str(slot["name"]): _ask(slot) for slot in slots}
    _write_rendered_bundle(folder, render(body, answers))
    console.print(f"[bundle] wizard wrote {folder} from template {template!r}")


def _write_empty_bundle(folder: Path, name: str) -> None:
    for slot in _BUNDLE_SLOTS:
        (folder / slot).write_text("", encoding="utf-8")
    (folder / "bundle.toml").write_text(_BUNDLE_TEMPLATE_TOML.format(name=name), encoding="utf-8")


def _read_template(template: str) -> tuple[list[dict[str, Any]], str]:
    path = files("topologies.session.prompt_assembly.guidance_bundles").joinpath(
        "templates", f"{template}.tmpl.md"
    )
    if not path.is_file():
        console.print(f"[bundle] no template at {path}")
        raise SystemExit(EXIT_CONFIG)
    header, body = parse_template_header(path.read_text(encoding="utf-8"))
    return header["slots"], body


def _ask(slot: dict[str, Any]) -> str | bool:
    question = str(slot.get("prompt", slot["name"]))
    kind = slot.get("kind")
    if kind == "bool":
        return click.confirm(question, default=False)
    if kind == "pick":
        return _ask_for_choice(question, list(slot.get("choices") or []))
    return str(click.prompt(question, default="", show_default=False))


def _ask_for_choice(question: str, choices: list[str]) -> str:
    if not choices:
        return str(click.prompt(question, type=str, default=""))
    return str(click.prompt(question, type=click.Choice(choices), default=choices[0]))


def _write_rendered_bundle(folder: Path, rendered: str) -> None:
    for filename, lines in _sections(rendered).items():
        text = "".join(lines).strip("\n") + "\n" if lines else ""
        (folder / filename).write_text(text, encoding="utf-8")


def _sections(rendered: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {filename: [] for filename in _BUNDLE_FILES}
    current: list[str] | None = None
    for line in rendered.splitlines(keepends=True):
        heading = line.strip()
        if heading.startswith("== ") and heading.endswith(" =="):
            current = sections.get(heading[3:-3].strip())
        elif current is not None:
            current.append(line)
    return sections


@bundle_group.command("ls", help="List directories under `~/.substrate/bundles/`.")
def bundle_ls() -> None:
    root = _bundles_root()
    if not root.exists():
        return
    for entry in sorted(root.iterdir()):
        if entry.is_dir():
            click.echo(entry.name)


@bundle_group.command("show", help="Print bundle.toml + methodology + corpus tree for a bundle.")
@click.argument("name")
def bundle_show(name: str) -> None:
    folder = _existing_bundle(name)
    click.echo(f"# {folder}")
    click.echo()
    for filename in _BUNDLE_FILES:
        path = folder / filename
        if path.is_file():
            click.echo(f"── {filename} ──")
            click.echo(path.read_text(encoding="utf-8").rstrip())
            click.echo()
    corpus = folder / "corpus"
    if corpus.is_dir():
        click.echo("── corpus ──")
        for path in sorted(corpus.rglob("*")):
            if path.is_file():
                click.echo(f"  {path.relative_to(folder)}")


@bundle_group.command("edit", help="Open the bundle dir in $EDITOR.")
@click.argument("name")
def bundle_edit(name: str) -> None:
    folder = _existing_bundle(name)
    subprocess.run([os.environ.get("EDITOR", "vi"), str(folder)], check=False)

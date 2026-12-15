# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `bundle` verb and its subverbs."""

from __future__ import annotations

from importlib.resources import files
from pathlib import Path

import click

from command_line.console import EXIT_CONFIG, console
from topologies.session.prompt_assembly.guidance_bundles.template import parse_template_header
from topologies.session.prompt_assembly.guidance_bundles.template import render as render_template


def _bundles_root_cli() -> Path:
    from substrate.installation.home import substrate_home

    return substrate_home() / "bundles"


_BUNDLE_TEMPLATE_TOML = """# bundle.toml — see the tech spec for slot semantics.

name = "{name}"
description = ""
schema_version = 1
extends = []

[tools]
enabled = []
"""

_BUNDLE_SLOTS = ("methodology.md", "style.md", "per-turn.md")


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
    target = _bundles_root_cli() / name
    if target.exists():
        console.print(f"[bundle] {target} already exists")
        raise SystemExit(EXIT_CONFIG)
    target.mkdir(parents=True)
    (target / "corpus").mkdir()
    if template is None:
        for slot in _BUNDLE_SLOTS:
            (target / slot).write_text("", encoding="utf-8")
        (target / "bundle.toml").write_text(
            _BUNDLE_TEMPLATE_TOML.format(name=name), encoding="utf-8"
        )
        console.print(f"[bundle] scaffolded {target}")
        return
    _run_bundle_wizard(name, target, template)


def _run_bundle_wizard(name: str, target: Path, template_name: str) -> None:
    render = render_template

    filename = f"{template_name}.tmpl.md"
    template_path = files("topologies.session.prompt_assembly.guidance_bundles").joinpath(
        "templates", filename
    )
    if not template_path.is_file():
        fallback_path = files("substrate.examples").joinpath("templates", filename)
        if not fallback_path.is_file():
            console.print(f"[bundle] no template at {template_path}")
            raise SystemExit(EXIT_CONFIG)
        template_path = fallback_path
    source = template_path.read_text(encoding="utf-8")
    header, body = parse_template_header(source)

    values: dict[str, str | bool] = {"name": name}
    for slot in header["slots"]:
        slot_name = str(slot["name"])
        kind = str(slot.get("kind", "text_line"))
        prompt = str(slot.get("prompt", slot_name))
        if kind == "bool":
            values[slot_name] = click.confirm(prompt, default=False)
        elif kind == "pick":
            choices = list(slot.get("choices") or [])
            answer = click.prompt(
                prompt,
                type=click.Choice(choices) if choices else str,
                default=choices[0] if choices else "",
            )
            values[slot_name] = str(answer)
        else:
            values[slot_name] = click.prompt(prompt, default="", show_default=False)

    rendered = render(body, values)
    _write_rendered_bundle(target, rendered)
    console.print(f"[bundle] wizard wrote {target} from template {template_name!r}")


def _write_rendered_bundle(target: Path, rendered: str) -> None:
    file_map = {
        "bundle.toml": "bundle.toml",
        "methodology.md": "methodology.md",
        "style.md": "style.md",
        "per-turn.md": "per-turn.md",
    }
    current: str | None = None
    buffers: dict[str, list[str]] = {name: [] for name in file_map}
    for line in rendered.splitlines(keepends=True):
        stripped = line.strip()
        if stripped.startswith("== ") and stripped.endswith(" =="):
            header_name = stripped[3:-3].strip()
            current = file_map.get(header_name)
            continue
        if current is not None:
            buffers[current].append(line)
    for filename, lines in buffers.items():
        text = "".join(lines).strip("\n") + "\n" if lines else ""
        (target / filename).write_text(text, encoding="utf-8")


@bundle_group.command("ls", help="List directories under `~/.substrate/bundles/`.")
def bundle_ls() -> None:
    if not _bundles_root_cli().exists():
        return
    for entry in sorted(_bundles_root_cli().iterdir()):
        if entry.is_dir():
            click.echo(entry.name)


@bundle_group.command("show", help="Print bundle.toml + methodology + corpus tree for a bundle.")
@click.argument("name")
def bundle_show(name: str) -> None:
    target = _bundles_root_cli() / name
    if not target.exists():
        console.print(f"[bundle] no bundle named {name!r} at {target}")
        raise SystemExit(EXIT_CONFIG)
    click.echo(f"# {target}")
    click.echo()
    for slot in ("bundle.toml", *_BUNDLE_SLOTS):
        path = target / slot
        if path.is_file():
            click.echo(f"── {slot} ──")
            click.echo(path.read_text(encoding="utf-8").rstrip())
            click.echo()
    corpus = target / "corpus"
    if corpus.is_dir():
        click.echo("── corpus ──")
        for path in sorted(corpus.rglob("*")):
            if path.is_file():
                click.echo(f"  {path.relative_to(target)}")


@bundle_group.command("edit", help="Open the bundle dir in $EDITOR.")
@click.argument("name")
def bundle_edit(name: str) -> None:
    import os as _os
    import subprocess

    target = _bundles_root_cli() / name
    if not target.exists():
        console.print(f"[bundle] no bundle named {name!r} at {target}")
        raise SystemExit(EXIT_CONFIG)
    editor = _os.environ.get("EDITOR", "vi")
    subprocess.run([editor, str(target)], check=False)

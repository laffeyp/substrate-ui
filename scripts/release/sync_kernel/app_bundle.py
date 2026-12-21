# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What an app bundle says it is, and who signed it."""

from __future__ import annotations

import os
import plistlib
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .commands import Commands
from .utils import require


class AppIdentity:
    def __init__(
        self, install: str, product_name: str, app_id: str, executable_name: str, scheme: str
    ) -> None:
        self.install = install
        self.product_name = product_name
        self.app_id = app_id
        self.executable_name = executable_name
        self.scheme = scheme

    @classmethod
    def from_record(cls, install: str, record: Mapping[str, str]) -> AppIdentity:
        return cls(
            install,
            product_name=record["productName"],
            app_id=record["appId"],
            executable_name=record["executableName"],
            scheme=record["scheme"],
        )


class Signer:
    def __init__(self, name: str) -> None:
        self.name = name

    @property
    def team(self) -> str:
        return self.name[-11:-1]


def properties_of(bundle: Path) -> dict[str, Any]:
    require(bundle.is_dir() and not bundle.is_symlink(), f"expected a complete .app: {bundle}")
    with (bundle / "Contents/Info.plist").open("rb") as info:
        return plistlib.load(info)


def version_parts(value: object) -> tuple[int, ...]:
    message = f"invalid bundle build version: {value!r}"
    require(isinstance(value, str) and re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", value), message)
    parts = [int(part) for part in str(value).split(".")]
    while len(parts) > 1 and parts[-1] == 0:
        parts.pop()
    return tuple(parts)


def build_version(
    properties: Mapping[str, Any], identity: AppIdentity, ui_version: str, head: str
) -> tuple[int, ...]:
    for key, expected in (
        ("CFBundleIdentifier", identity.app_id),
        ("CFBundleName", identity.product_name),
        ("CFBundleExecutable", identity.executable_name),
        ("CFBundleShortVersionString", ui_version),
        ("SubstrateUICommit", head),
    ):
        found = properties.get(key)
        require(found == expected, f"{key} mismatch: expected {expected!r}, got {found!r}")
    schemes = {
        scheme
        for url_type in properties.get("CFBundleURLTypes", [])
        for scheme in url_type.get("CFBundleURLSchemes", [])
    }
    require(identity.scheme in schemes, "bundle is missing the selected install's URL scheme")
    return version_parts(properties.get("CFBundleVersion"))


def packaging_signer(commands: Commands, environment: Mapping[str, str]) -> Signer:
    configured = commands.output_of(
        "node",
        "-p",
        "require('./electron-builder.config.js').mac.identity",
        environment=environment,
    ).stdout.strip()
    require(
        re.fullmatch(r".+ \([A-Z0-9]{10}\)", configured),
        "packaging config has no expected Developer ID identity",
    )
    return Signer(configured)


def signed_code_hash(
    commands: Commands, bundle: Path, identity: AppIdentity, signer: Signer
) -> str:
    requirement = f'=anchor apple generic and certificate leaf[subject.OU] = "{signer.team}"'
    commands.run(
        "codesign", "--verify", "--deep", "--strict", "-R", requirement, bundle, timeout=60
    )
    shown = commands.output_of("codesign", "--display", "--verbose=4", bundle, timeout=10)
    lines = (shown.stdout + shown.stderr).splitlines()
    require(f"Identifier={identity.app_id}" in lines, f"unexpected signing identifier: {bundle}")
    require(
        f"Authority=Developer ID Application: {signer.name}" in lines
        and f"TeamIdentifier={signer.team}" in lines,
        f"unexpected Developer ID or TeamIdentifier: {bundle}",
    )
    require(
        any(re.search(r"flags=0x[0-9a-f]+\([^)]*\bruntime\b", line) for line in lines),
        f"signature lacks hardened runtime: {bundle}",
    )
    hashes = [line.removeprefix("CDHash=") for line in lines if line.startswith("CDHash=")]
    require(
        len(hashes) == 1 and re.fullmatch(r"[0-9a-fA-F]+", hashes[0]),
        f"signature has no code directory hash: {bundle}",
    )
    return hashes[0]


def find_candidate(output: Path, identifier: str) -> Path:
    matching = []
    for root, folders, _ in os.walk(output):
        for name in folders[:]:
            if name.endswith(".app"):
                folders.remove(name)
                bundle = Path(root) / name
                if properties_of(bundle).get("CFBundleIdentifier") == identifier:
                    matching.append(bundle)
    require(
        len(matching) == 1, f"expected exactly one candidate for {identifier}, found {matching}"
    )
    return matching[0]

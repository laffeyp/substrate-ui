# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Which substrate a bundled Python runtime holds, checked against the checkout it came from."""

from __future__ import annotations

import email
import hashlib
import json
import re
import tomllib
from collections.abc import Iterable
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

from .commands import Commands
from .utils import head_of, read_json, require

SOURCE_FILE = "KERNEL_SOURCE"
MARKER_FILE = "VERIFICATION_BUILD"


class KernelSource:
    def __init__(
        self,
        commit: str,
        version: str,
        packages_sha256: dict[str, str],
        wheel: str,
        wheel_sha256: str,
    ) -> None:
        self.commit = commit
        self.version = version
        self.packages_sha256 = packages_sha256
        self.wheel = wheel
        self.wheel_sha256 = wheel_sha256

    def to_json(self) -> dict[str, Any]:
        return {
            "commit": self.commit,
            "version": self.version,
            "releasable": False,
            "packages_sha256": self.packages_sha256,
            "wheel": self.wheel,
            "wheel_sha256": self.wheel_sha256,
        }

    @property
    def marker(self) -> str:
        return (
            f"local kernel update verification build: {self.commit} "
            f"wheel sha256={self.wheel_sha256}\n"
        )

    def is_stamped_on(self, runtime: Path) -> bool:
        return (
            read_json(runtime / SOURCE_FILE) == self.to_json()
            and (runtime / MARKER_FILE).read_text() == self.marker
        )


def package_digest(package: Path) -> str:
    require((package / "__init__.py").is_file(), f"substrate package missing: {package}")
    digest = hashlib.sha256()
    for path in sorted(package.rglob("*"), key=lambda path: path.relative_to(package).as_posix()):
        if not path.is_file() or "__pycache__" in path.parts or path.suffix == ".pyc":
            continue
        for part in (path.relative_to(package).as_posix().encode(), path.read_bytes()):
            digest.update(len(part).to_bytes(8, "big"))
            digest.update(part)
    return digest.hexdigest()


def site_packages(runtime: Path) -> Path:
    sites = list(runtime.glob("lib/python*/site-packages"))
    require(
        len(sites) == 1 and sites[0].resolve().is_relative_to(runtime.resolve()),
        f"expected one bundled site-packages: {runtime}",
    )
    return sites[0]


def wheel_packages(kernel: Path) -> list[str]:
    project = tomllib.loads((kernel / "pyproject.toml").read_text())
    return project["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"]


def bundled_digests(runtime: Path, packages: Iterable[str]) -> dict[str, str]:
    site = site_packages(runtime)
    return {package: package_digest(site / package) for package in packages}


def installed_wheel(runtime: Path, version: str) -> tuple[str, str]:
    site = site_packages(runtime)
    infos = list(site.glob("substrate_kernel-*.dist-info"))
    require(
        len(infos) == 1 and infos[0].resolve().is_relative_to(site.resolve()),
        f"expected one bundled substrate-kernel dist-info: {runtime}",
    )
    info = infos[0]
    metadata = email.message_from_bytes((info / "METADATA").read_bytes())
    require(
        metadata["Name"] == "substrate-kernel" and metadata["Version"] == version,
        f"unexpected substrate-kernel metadata: {info}",
    )
    require(
        all((info / name).stat().st_size > 0 for name in ("WHEEL", "RECORD")),
        f"incomplete wheel metadata: {info}",
    )
    origin = read_json(info / "direct_url.json")
    address = urlsplit(origin["url"])
    wheel = Path(unquote(address.path)).name
    digest = origin.get("archive_info", {}).get("hashes", {}).get("sha256", "")
    require(
        address.scheme == "file"
        and not address.netloc
        and address.path.startswith("/")
        and wheel.startswith("substrate_kernel-")
        and wheel.endswith(".whl")
        and "dir_info" not in origin
        and "vcs_info" not in origin
        and re.fullmatch(r"[0-9a-f]{64}", digest),
        f"substrate-kernel did not come from a hashed local wheel: {info}",
    )
    require(
        origin["archive_info"].get("hash") in (None, f"sha256={digest}"),
        f"wheel hash records disagree: {info}",
    )
    return wheel, digest


def stamp_runtime(
    commands: Commands, checkout: Path, kernel: Path, runtime: Path, kernel_head: str
) -> KernelSource:
    refresh = read_json(checkout / ".venv/substrate-kernel-refresh.json")
    recorded = read_json(runtime / SOURCE_FILE)
    _require_local_install(checkout, kernel, refresh)
    version = tomllib.loads((kernel / "pyproject.toml").read_text())["project"]["version"]
    require(
        head_of(commands, kernel) == kernel_head == recorded["commit"]
        and version == recorded["version"] == refresh["version"],
        "kernel changed or the runtime did not build the refreshed revision/version",
    )
    local = {Path(path).name: package_digest(kernel / path) for path in wheel_packages(kernel)}
    bundled = bundled_digests(runtime, local)
    require(
        bundled == refresh["packages_sha256"] == local,
        "runtime kernel files differ from the refreshed local source",
    )
    wheel, wheel_sha256 = installed_wheel(runtime, version)
    source = KernelSource(kernel_head, version, bundled, wheel, wheel_sha256)
    (runtime / SOURCE_FILE).write_text(json.dumps(source.to_json(), sort_keys=True) + "\n")
    (runtime / MARKER_FILE).write_text(source.marker)
    return source


def _require_local_install(checkout: Path, kernel: Path, refresh: dict[str, Any]) -> None:
    project = tomllib.loads((checkout / "pyproject.toml").read_text())
    pin = project["tool"]["uv"]["sources"]["substrate-kernel"]
    require(
        (checkout / pin["path"]).resolve() == kernel
        and not pin.get("editable", False)
        and refresh["distribution"] == "substrate-kernel"
        and Path(refresh["selected_source"]) == kernel
        and refresh["editable"] is False,
        "local kernel refresh did not select the non-editable sibling library",
    )

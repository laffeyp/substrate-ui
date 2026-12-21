# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A checkout of substrate and an app with that substrate installed, both made for one test, to run
the refresh script on. A stand-in for `uv` installs nothing, so the script checks what is there."""

from __future__ import annotations

import base64
import csv
import hashlib
import json
import os
import shutil
import subprocess
import venv
from pathlib import Path

UI = Path(__file__).resolve().parents[2]
REFRESH = UI / "scripts" / "release" / "install-local-substrate.sh"
DISTRIBUTION = "substrate-kernel"
INFO = "substrate_kernel-2.0.0.dist-info"
PACKAGES = ("src/substrate", "example_topologies")


def package_contents(root: Path) -> dict[str, bytes]:
    return {
        path.relative_to(root).as_posix(): path.read_bytes()
        for path in root.rglob("*")
        if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc"
    }


def digest(files: dict[str, bytes]) -> str:
    framed = b"".join(
        len(name.encode()).to_bytes(8, "big") + name.encode() + len(data).to_bytes(8, "big") + data
        for name, data in sorted(files.items())
    )
    return hashlib.sha256(framed).hexdigest()


class DisposableCheckout:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.root = folder / "substrate"
        self._ui = folder / "ui"
        self._environment = self._ui / ".venv"
        self._script = self._ui / "scripts" / "release" / REFRESH.name
        self._write_checkout()
        self._write_app()
        venv.create(self._environment, with_pip=False, symlinks=True)
        self._site = self._site_folder()
        self.metadata = self._site / INFO
        self._install()
        self._stand_in_for_uv()

    def _write_checkout(self) -> None:
        for package in PACKAGES:
            (self.root / package).mkdir(parents=True)
            (self.root / package / "__init__.py").write_text("value = 'old'\n")
        (self.root / "pyproject.toml").write_text(
            '[build-system]\nrequires = ["hatchling"]\nbuild-backend = "hatchling.build"\n'
            '[project]\nname = "substrate-kernel"\nversion = "2.0.0"\nreadme = "README.md"\n'
            f"[tool.hatch.build.targets.wheel]\npackages = {json.dumps(PACKAGES)}\n"
        )
        (self.root / "README.md").write_text("Fixture package\n")
        (self.root / "LICENSE").write_text("Fixture license\n")

    def _write_app(self) -> None:
        self._script.parent.mkdir(parents=True)
        shutil.copyfile(REFRESH, self._script)
        shutil.copyfile(UI / ".python-version", self._ui / ".python-version")
        (self._ui / "pyproject.toml").write_text(
            '[tool.uv.sources]\nsubstrate-kernel = {path = "../substrate", editable = false}\n'
        )

    def _site_folder(self) -> Path:
        ask = "import sysconfig; print(sysconfig.get_path('purelib'))"
        python = self._environment / "bin" / "python"
        answer = subprocess.check_output([python, "-I", "-c", ask], text=True, timeout=10)
        return Path(answer.strip())

    def _install(self) -> None:
        for package in PACKAGES:
            shutil.copytree(self.root / package, self._site / Path(package).name)
        self.metadata.mkdir()
        (self.metadata / "WHEEL").write_text(
            "Wheel-Version: 1.0\nGenerator: fixture\nRoot-Is-Purelib: true\nTag: py3-none-any\n"
        )
        source = {"url": self.root.as_uri(), "dir_info": {}}
        (self.metadata / "direct_url.json").write_text(json.dumps(source))
        self.write_metadata("")

    def write_metadata(self, description: str) -> None:
        (self.metadata / "METADATA").write_text(
            f"Name: {DISTRIBUTION}\nVersion: 2.0.0\n{description}"
        )
        listed = [
            path
            for path in sorted([self._site / "substrate" / "__init__.py", *self.metadata.iterdir()])
            if path.name != "RECORD"
        ]
        with (self.metadata / "RECORD").open("w", newline="") as record:
            writer = csv.writer(record)
            for path in listed:
                data = path.read_bytes()
                checksum = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=")
                name = path.relative_to(self._site).as_posix()
                writer.writerow([name, f"sha256={checksum.decode()}", len(data)])
            writer.writerow([f"{INFO}/RECORD", "", ""])

    def _stand_in_for_uv(self) -> None:
        uv = self._environment / "bin" / "uv"
        uv.write_text("#!/bin/sh\nexit 0\n")
        uv.chmod(0o755)

    def refresh(self) -> subprocess.CompletedProcess[str]:
        path = f"{self._environment / 'bin'}{os.pathsep}{os.environ['PATH']}"
        return subprocess.run(
            ["bash", self._script],
            env={**os.environ, "PATH": path},
            capture_output=True,
            text=True,
            timeout=10,
        )

    def stamp(self) -> bytes:
        stamp = (self._environment / "substrate-install.json").read_bytes()
        assert (self._environment / "substrate-kernel-refresh.json").read_bytes() == stamp
        return stamp

    def inputs(self) -> dict[str, bytes]:
        modules = [f"{package}/__init__.py" for package in PACKAGES]
        names = ["pyproject.toml", "README.md", "LICENSE", *modules]
        return {name: (self.root / name).read_bytes() for name in names}

    def packages(self) -> dict[str, dict[str, bytes]]:
        return {Path(path).name: package_contents(self.root / path) for path in PACKAGES}

    def distribution_files(self) -> dict[str, bytes]:
        installed = {**self.packages(), INFO: package_contents(self.metadata)}
        return {
            f"{folder}/{name}": data
            for folder, files in installed.items()
            for name, data in files.items()
        }

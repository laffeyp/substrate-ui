# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Start one checkout's server with a noneditable install of its sibling substrate."""

from __future__ import annotations

import json
import runpy
import shutil
import subprocess
import sys
import sysconfig
from importlib import import_module, metadata, util
from pathlib import Path


def revision(checkout: Path) -> str | None:
    if not (checkout / ".git").exists():
        return None
    return subprocess.check_output(
        ["git", "-C", str(checkout), "rev-parse", "HEAD"], text=True
    ).strip()


def package_files(package: Path) -> dict[Path, bytes]:
    return {
        file.relative_to(package): file.read_bytes()
        for file in package.rglob("*")
        if file.is_file() and "__pycache__" not in file.parts and file.suffix != ".pyc"
    }


def installed_origin(source: Path) -> Path:
    site_packages = Path(sysconfig.get_path("purelib")).resolve()
    expected = site_packages / "substrate" / "__init__.py"
    spec = util.find_spec("substrate")
    loaded = Path(spec.origin).resolve() if spec is not None and spec.origin else None
    if loaded is None or sys.prefix == sys.base_prefix or loaded != expected:
        raise ImportError(
            f"substrate must load from the virtual environment at {expected}; got {loaded}"
        )
    distribution = metadata.distribution("substrate-kernel")
    direct_url = json.loads(distribution.read_text("direct_url.json") or "{}")
    if distribution.locate_file("substrate/__init__.py") != loaded or direct_url.get(
        "dir_info", {}
    ).get("editable", False):
        raise ImportError(
            f"substrate at {loaded} must be a noneditable substrate-kernel installation"
        )
    if package_files(source) != package_files(loaded.parent):
        raise ImportError(f"installed substrate at {loaded.parent} does not match {source}")
    return loaded


def load_from(expected: Path) -> None:
    loaded = Path(str(import_module("substrate").__file__)).resolve()
    if loaded != expected:
        raise ImportError(f"loaded {loaded}, expected {expected}")


def write_sources(server: Path, library: Path, module: Path, source: Path) -> None:
    sources = {
        "module": str(module),
        "ui_commit": revision(server.parent),
        "substrate_source": str(source),
        "substrate_commit": revision(library),
        "editable": False,
    }
    Path("sources.json").write_text(json.dumps(sources))


def main() -> None:
    sys.argv.pop(0)
    server = Path(sys.argv[0]).resolve()
    library = (server.parent.parent / "substrate").resolve()
    source = (library / "src" / "substrate").resolve(strict=True)
    sys.path.insert(0, str(server.parent))
    module = installed_origin(source)
    load_from(module)
    if shutil.which("claude") != str(Path.cwd() / "bin" / "claude"):
        raise RuntimeError("expected only the scratch claude stand-in")
    write_sources(server, library, module, source)
    runpy.run_path(str(server), run_name="__main__")


if __name__ == "__main__":
    main()

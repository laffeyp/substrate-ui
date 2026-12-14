# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Start one checkout's server with its sibling substrate and verify the actual import."""

from __future__ import annotations

import json
import runpy
import shutil
import subprocess
import sys
from pathlib import Path


def revision(checkout: Path) -> str | None:
    if not (checkout / ".git").exists():
        return None
    return subprocess.check_output(
        ["git", "-C", str(checkout), "rev-parse", "HEAD"], text=True
    ).strip()


def main() -> None:
    sys.argv.pop(0)
    server = Path(sys.argv[0])
    source = (server.parent.parent / "substrate" / "src").resolve(strict=True)
    sys.path[:0] = [str(server.parent), str(source)]
    import substrate

    loaded = Path(substrate.__file__).resolve()
    expected = source / "substrate" / "__init__.py"
    if loaded != expected:
        raise ImportError(f"loaded {loaded}, expected {expected}")
    if shutil.which("claude") != str(Path.cwd() / "bin" / "claude"):
        raise RuntimeError("expected only the scratch claude stand-in")
    sources = {
        "module": str(loaded),
        "ui_commit": revision(server.parent),
        "substrate_commit": revision(source.parent),
    }
    Path("sources.json").write_text(json.dumps(sources))
    runpy.run_path(str(server), run_name="__main__")


if __name__ == "__main__":
    main()

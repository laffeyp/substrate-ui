"""The import contract: only substrate_boundary.py may import the substrate package.

Card 543 (stage 0 of the import-boundary refactor). substrate-ui reaches past
substrate.api into topology, kernel and adapter internals; substrate_boundary.py
re-exports every name it uses under today's spelling, so a later substrate rename
changes that one file and no other. This test holds the line: any other
substrate-ui module that imports `substrate` fails here, naming the file.

Why a pytest and not an import-linter contract: substrate-ui has no import-linter
config and is a tree of loose top-level modules with no __init__.py, while
import-linter (grimp) builds its graph from importable PACKAGES — it raises
NotATopLevelModule on a single-file module like server.py, so it cannot cover the
repo-root files that matter most. This AST scan reads every in-scope .py directly,
so it covers server.py and the other root modules that import-linter cannot reach.

Known exceptions outside this scan (Python held in strings / shell, which an AST
scan does not read): harness/shakeout/handoff_live.ts, harness/shakeout/
topologies_live.ts, scripts/fetch-python-runtime.sh.
"""

from __future__ import annotations

import ast
from pathlib import Path

# The one module allowed to import substrate.
BOUNDARY = "substrate_boundary.py"

# Directories left out of the scan: deprecated copies, build/output trees, vendored
# environments, and archived planning (the k345 superseded test under process/planning/
# imports substrate and stays as history).
EXCLUDED_DIRS = {
    "_deprecated",
    "build",
    "dist-electron",
    "dist-electron-next",
    ".venv",
    "node_modules",
    "process/planning",
}


def _in_scope(path: Path, ui_root: Path) -> bool:
    rel = path.relative_to(ui_root).as_posix()
    for ex in EXCLUDED_DIRS:
        if rel == ex or rel.startswith(ex + "/"):
            return False
    return True


def _imports_substrate(tree: ast.AST) -> bool:
    for node in ast.walk(tree):
        names: list[str] = []
        if isinstance(node, ast.ImportFrom) and node.module:
            names = [node.module]
        elif isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        for name in names:
            if name == "substrate" or name.startswith("substrate."):
                return True
    return False


def test_only_substrate_boundary_imports_substrate() -> None:
    ui_root = Path(__file__).resolve().parent.parent
    sources = sorted(p for p in ui_root.rglob("*.py") if _in_scope(p, ui_root))
    assert sources, "no substrate-ui .py files found to scan — the contract would be vacuous"

    offenders = [
        p.relative_to(ui_root).as_posix()
        for p in sources
        if p.name != BOUNDARY and _imports_substrate(ast.parse(p.read_text(), filename=str(p)))
    ]
    assert not offenders, (
        "substrate must be imported only through substrate_boundary.py; "
        f"these files import it directly: {offenders}"
    )


def _imports_private_substrate(tree: ast.AST) -> list[str]:
    """Return every `substrate._...` or `substrate.*._...` module path imported.

    A module path whose any segment starts with `_` (other than the dunders `__init__`
    and `__main__`) is private; substrate-ui — even through substrate_boundary.py —
    may not reach it. The clause survives beyond the boundary refactor so that if a
    future private subpackage lands, substrate-ui cannot sneak past it.
    """
    bad: list[str] = []
    for node in ast.walk(tree):
        names: list[str] = []
        if isinstance(node, ast.ImportFrom) and node.module:
            names = [node.module]
        elif isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        for name in names:
            if not (name == "substrate" or name.startswith("substrate.")):
                continue
            parts = name.split(".")
            for seg in parts[1:]:
                if seg.startswith("_") and not (seg.startswith("__") and seg.endswith("__")):
                    bad.append(name)
                    break
    return bad


def test_substrate_boundary_does_not_reach_private_modules() -> None:
    """r4:249: 'the import contract in substrate-ui forbids [`_internal` modules]'.

    Even the sanctioned boundary file may not reach a substrate module whose path
    segment starts with `_`. This clause holds the convention forward: if substrate
    later moves code under `_internal/` (or any other underscore-prefixed submodule),
    substrate-ui cannot import from it without renaming the gate first.
    """
    ui_root = Path(__file__).resolve().parent.parent
    boundary = ui_root / BOUNDARY
    assert boundary.exists(), f"{BOUNDARY} missing"
    tree = ast.parse(boundary.read_text(), filename=str(boundary))
    private = _imports_private_substrate(tree)
    # The boundary file is allowed to USE private symbols aliased with `_` locally
    # (e.g. `substrate_home as _substrate_home`); this clause only forbids reaching
    # into private MODULES like `substrate.kernel._bus` or `substrate._internal.X`.
    assert not private, (
        f"{BOUNDARY} must not import private substrate modules: {sorted(set(private))}"
    )

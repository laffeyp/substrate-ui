"""Checks the app's Python against its form and python-form.md's rules for files and folders."""

from __future__ import annotations

import ast
import builtins
import re
from functools import cache
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
FORM_FILE = (
    ROOT.parent / "substrate/process/planning/2026-12-16-refactor-direction/FORM-substrate-ui.md"
)
PACKAGES = tuple(ROOT / name for name in ("backend", "command_line", "topologies"))
TESTS_DIR = ROOT / "tests"
OTHER_TEST_FOLDERS = {"fixtures", "harness", "scripts", "support"}
CATCH_ALLS = {"names", "limits", "constants", "common", "misc", "support"}
ERROR_MODULES = {"exceptions.py", "exc.py"}
HISTORY = re.compile(
    r"(?i:\b(?:stage|sprint|round|wave) ?[0-9]|decision #|amendment)"
    r"|§|\br[0-9]+:|\b[Cc]ard [A-Z]?[0-9]|\bK[0-9]+\b|\b[A-Z]-[A-Z]+-[0-9]+|\bD-[0-9]+|\(\)\."
)
BUILTIN_ERRORS = {
    name
    for name, value in vars(builtins).items()
    if isinstance(value, type) and issubclass(value, BaseException)
}


def _from_root(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def _files(package: Path) -> list[Path]:
    found = (path for path in package.rglob("*") if path.is_file())
    return sorted(path for path in found if "__pycache__" not in path.parts)


def _modules() -> list[Path]:
    packaged = (path for package in PACKAGES for path in _files(package) if path.suffix == ".py")
    return [*sorted(ROOT.glob("*.py")), *packaged]


MODULES = _modules()
FACES = [module for module in MODULES if module.name == "__init__.py"]


@cache
def _parsed(module: Path) -> ast.Module:
    return ast.parse(module.read_text(encoding="utf-8"))


def _target_tree() -> set[str]:
    section = FORM_FILE.read_text(encoding="utf-8").split("\n## The Python\n", 1)[1]
    modules: set[str] = set()
    folders: list[str] = []
    for line in section.split("```", 2)[1].splitlines():
        if not line.strip():
            continue
        depth = (len(line) - len(line.lstrip())) // 2
        name = line.split()[0]
        del folders[depth:]
        if name.endswith("/"):
            folders.append(name.rstrip("/"))
        elif name.endswith(".py"):
            modules.add("/".join([*folders, name]))
    return modules


def _base_names(node: ast.ClassDef) -> set[str]:
    return {
        base.id if isinstance(base, ast.Name) else getattr(base, "attr", "") for base in node.bases
    }


def _classes() -> list[tuple[Path, ast.ClassDef]]:
    return [
        (module, node)
        for module in MODULES
        for node in ast.walk(_parsed(module))
        if isinstance(node, ast.ClassDef)
    ]


def _error_names(classes: list[tuple[Path, ast.ClassDef]]) -> set[str]:
    known = set(BUILTIN_ERRORS)
    while True:
        grown = known | {node.name for _, node in classes if _base_names(node) & known}
        if grown == known:
            return known
        known = grown


def _names_of_parts(module: Path) -> list[str]:
    return [part.removesuffix(".py") for part in module.relative_to(ROOT).parts]


def _is_submodule(face: Path, name: str) -> bool:
    return (face.parent / f"{name}.py").is_file() or (face.parent / name / "__init__.py").is_file()


def _stated_names(face: Path) -> list[str] | None:
    for node in _parsed(face).body:
        if isinstance(node, ast.Assign) and ast.unparse(node.targets[0]) == "__all__":
            return list(ast.literal_eval(node.value))
    return None


def _imports(face: Path) -> list[ast.Import | ast.ImportFrom]:
    return [node for node in _parsed(face).body if isinstance(node, ast.Import | ast.ImportFrom)]


def test_the_modules_of_the_app_are_those_of_its_form() -> None:
    target = _target_tree()
    actual = {_from_root(module) for module in MODULES}
    assert not target - actual, f"missing: {sorted(target - actual)}"
    assert not actual - target, f"not in the form: {sorted(actual - target)}"


def test_a_folder_of_tests_is_named_for_a_folder_of_the_app() -> None:
    folders = {path.parent.relative_to(TESTS_DIR) for path in TESTS_DIR.glob("*/**/test_*.py")}
    mirrored = [folder for folder in folders if folder.parts[0] not in OTHER_TEST_FOLDERS]
    assert [
        str(folder) for folder in mirrored if not (ROOT / folder / "__init__.py").is_file()
    ] == []


@pytest.mark.parametrize("package", PACKAGES, ids=_from_root)
def test_no_file_is_empty(package: Path) -> None:
    assert [_from_root(path) for path in _files(package) if not path.stat().st_size] == []


def test_errors_live_in_errors_modules() -> None:
    classes = _classes()
    errors = _error_names(classes)
    stray = [
        f"{_from_root(module)}: {node.name}"
        for module, node in classes
        if node.name in errors and module.name not in ERROR_MODULES
    ]
    assert stray == []


@pytest.mark.parametrize("module", MODULES, ids=_from_root)
def test_no_module_has_a_catch_all_name(module: Path) -> None:
    assert [name for name in _names_of_parts(module) if name.strip("_") in CATCH_ALLS] == []


@pytest.mark.parametrize("module", MODULES, ids=_from_root)
def test_no_module_is_underscored(module: Path) -> None:
    underscored = [name for name in _names_of_parts(module) if name.startswith("_")]
    assert [name for name in underscored if not name.startswith("__")] == []


@pytest.mark.parametrize("module", MODULES, ids=_from_root)
def test_a_module_opens_with_a_description(module: Path) -> None:
    assert ast.get_docstring(_parsed(module))


@pytest.mark.parametrize("module", MODULES, ids=_from_root)
def test_the_description_of_a_module_cites_no_history(module: Path) -> None:
    assert HISTORY.findall(ast.get_docstring(_parsed(module)) or "") == []


@pytest.mark.parametrize("face", FACES, ids=_from_root)
def test_a_package_states_its_names(face: Path) -> None:
    assert _stated_names(face)


@pytest.mark.parametrize("face", FACES, ids=_from_root)
def test_a_package_imports_its_names_unless_each_is_a_module_of_its_own(face: Path) -> None:
    stated = _stated_names(face) or []
    assert _imports(face) or all(_is_submodule(face, name) for name in stated)


@pytest.mark.parametrize("face", FACES, ids=_from_root)
def test_a_package_hides_none_of_its_modules(face: Path) -> None:
    modules = {path.stem for path in face.parent.iterdir() if path != face}
    imported = {
        alias.asname or alias.name
        for node in _imports(face)
        if isinstance(node, ast.ImportFrom) and node.module
        for alias in node.names
    }
    assert sorted(imported & modules) == []

# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Check the runtime packager's inputs and import gate without building the app."""

from __future__ import annotations

import re
import subprocess
import sys
import venv
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
SCRIPT = REPO / "scripts" / "release" / "fetch-python-runtime.sh"


def test_bundle_python_matches_the_actual_ui_interpreter() -> None:
    bundle_version = re.search(r'^PY_VER="([^"]+)"$', SCRIPT.read_text(), re.MULTILINE)
    assert bundle_version is not None
    actual_version = subprocess.check_output(
        [
            REPO / ".venv/bin/python",
            "-I",
            "-c",
            "import platform; print(platform.python_version())",
        ],
        text=True,
        timeout=30,
    ).strip()
    assert actual_version == bundle_version[1] == (REPO / ".python-version").read_text().strip()


def test_version_mismatch_stops_before_building(tmp_path: Path) -> None:
    scripts = tmp_path / "scripts" / "release"
    scripts.mkdir(parents=True)
    script = scripts / SCRIPT.name
    script.write_bytes(SCRIPT.read_bytes())
    (tmp_path / ".python-version").write_bytes((REPO / ".python-version").read_bytes())

    interpreter = tmp_path / ".venv/bin/python"
    interpreter.parent.mkdir(parents=True)
    interpreter.write_text("#!/bin/sh\nprintf '3.0.0\\n'\n")
    interpreter.chmod(0o755)

    result = subprocess.run(
        ["bash", script], cwd=tmp_path, capture_output=True, text=True, timeout=30
    )
    assert result.returncode == 1
    assert "source mode runs Python 3.0.0; this script bundles" in result.stderr
    assert not (tmp_path / "build").exists()


def test_ui_runtime_export_contains_only_registry_pins(tmp_path: Path) -> None:
    export = re.search(
        r'^\([^\n]*\buv export\b.*?\) > "\$REQS"$',
        SCRIPT.read_text(),
        re.MULTILINE | re.DOTALL,
    )
    assert export is not None
    requirements = tmp_path / "requirements.txt"
    result = subprocess.run(
        ["bash", "-eu", "-c", 'REPO="$1"\nREQS="$2"\n' + export[0], "export", REPO, requirements],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stderr
    pins = set()
    for line in requirements.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        pin = re.fullmatch(r"([a-z0-9-]+)==\S+(?: ; .+)?", line)
        assert pin is not None, line
        pins.add(pin[1])
    assert {"click", "httpx", "msgspec", "python-ulid", "rich", "tokenizers"} <= pins
    assert {
        "substrate-kernel",
        "substrate-ui",
        "cmudict",
        "lexicalrichness",
        "nolds",
        "powerlaw",
        "river",
        "textstat",
    }.isdisjoint(pins)
    assert all(not name.startswith("pytest") for name in pins)


@pytest.fixture
def runtime(tmp_path: Path) -> tuple[Path, Path]:
    prefix = tmp_path / "runtime"
    venv.create(prefix, with_pip=False, symlinks=True)
    site_packages = prefix / f"lib/python{sys.version_info.major}.{sys.version_info.minor}"
    return prefix / "bin/python", site_packages / "site-packages"


def _run_gate(runtime: tuple[Path, Path], *packages: str) -> subprocess.CompletedProcess[str]:
    gate = re.search(
        r'^"\$PY"[^\n]*<<\'IMPORT_GATE\'\n.*?^IMPORT_GATE$',
        SCRIPT.read_text(),
        re.MULTILINE | re.DOTALL,
    )
    assert gate is not None
    python, site_packages = runtime
    settings = 'PY="$1"\nSP="$2"\nshift 2\nKERNEL_PACKAGES=("$@")\n'
    return subprocess.run(
        ["bash", "-eu", "-c", settings + gate[0], "import-gate", python, site_packages, *packages],
        capture_output=True,
        text=True,
        timeout=30,
    )


def _write_module(root: Path, name: str, contents: str = "") -> None:
    module = root / name
    module.parent.mkdir(parents=True, exist_ok=True)
    module.write_text(contents)


def test_gate_imports_production_packages_and_skips_test_helpers(
    runtime: tuple[Path, Path], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, site_packages = runtime
    external = tmp_path / "external"
    _write_module(external, "pytest.py", "raise SystemExit('imported external pytest')\n")
    monkeypatch.setenv("PYTHONPATH", str(external))

    for name in (
        "example_topologies/__init__.py",
        "example_topologies/debate.py",
        "substrate/__init__.py",
        "substrate/production/__init__.py",
        "substrate_testing/__init__.py",
        "substrate_testing/conformance/__init__.py",
        "substrate_testing/conformance/report.py",
    ):
        _write_module(site_packages, name)
    _write_module(
        site_packages, "substrate/production/worker.py", "assert __name__.endswith('.worker')\n"
    )
    for name in (
        "substrate/testing_support/__init__.py",
        "substrate/production/testing_support.py",
        "substrate/production/__main__.py",
        "substrate_testing/runtime_faults.py",
    ):
        _write_module(site_packages, name, "raise SystemExit('executed an excluded module')\n")

    result = _run_gate(runtime, "substrate", "substrate_testing", "example_topologies")
    assert result.returncode == 0, result.stderr
    assert "import gate ok (5 modules)" in result.stdout


@pytest.mark.parametrize("folder", ["substrate/testing", "substrate_testing/conformance"])
def test_gate_detects_a_production_dependency_on_pytest(
    runtime: tuple[Path, Path], folder: str
) -> None:
    _, site_packages = runtime
    package = folder.partition("/")[0]
    _write_module(site_packages, f"{package}/__init__.py")
    _write_module(site_packages, f"{folder}/__init__.py")
    _write_module(site_packages, f"{folder}/module.py", "import pytest\n")

    result = _run_gate(runtime, package)

    module = f"{folder.replace('/', '.')}.module"
    assert result.returncode == 1
    assert f"{module} -> ModuleNotFoundError: No module named 'pytest'" in result.stderr


def test_gate_names_a_package_of_the_wheel_that_is_not_bundled(runtime: tuple[Path, Path]) -> None:
    _, site_packages = runtime
    _write_module(site_packages, "substrate/__init__.py")

    result = _run_gate(runtime, "substrate", "example_topologies")

    assert result.returncode == 1
    assert "expected bundled example_topologies under" in result.stderr


def test_gate_rejects_a_bundled_pytest_module(runtime: tuple[Path, Path]) -> None:
    _, site_packages = runtime
    _write_module(site_packages, "substrate/__init__.py")
    _write_module(site_packages, "pytest.py")

    result = _run_gate(runtime, "substrate")
    assert result.returncode == 1
    assert "pytest is present in the bundled runtime" in result.stderr


def test_gate_rejects_a_source_checkout_fallback(
    runtime: tuple[Path, Path], tmp_path: Path
) -> None:
    _, site_packages = runtime
    source = tmp_path / "checkout" / "src"
    _write_module(source, "substrate/__init__.py", "raise SystemExit('executed the checkout')\n")
    _write_module(site_packages, "checkout.pth", f"{source}\n")

    result = _run_gate(runtime, "substrate")
    assert result.returncode == 1
    assert "expected bundled substrate under" in result.stderr
    assert str(source / "substrate/__init__.py") in result.stderr
    assert "executed the checkout" not in result.stderr

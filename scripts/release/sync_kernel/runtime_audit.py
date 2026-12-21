# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Whether the interpreter inside a signed bundle holds what the app's lock names, and no more."""

from __future__ import annotations

import json
from collections.abc import Mapping
from pathlib import Path

from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

from .commands import Commands
from .kernel_runtime import site_packages
from .utils import require

KERNEL = "substrate-kernel"
KERNEL_EXTRAS = ("", "examples", "openai-compat")

type Distribution = tuple[str, str, list[str]]

AUDIT_RUNTIME = """
import importlib.metadata as metadata
import importlib.util
import json
import sys
from pathlib import Path

site = Path(sys.argv[1]).resolve()
if Path(sys.prefix).resolve() != site.parents[2]:
    raise SystemExit("bundled Python is using a different runtime")
spec = importlib.util.find_spec("substrate")
if spec is None or spec.origin is None or Path(spec.origin).resolve() != site / "substrate/__init__.py":
    raise SystemExit("substrate import is outside the bundled site-packages")
import substrate
from substrate_language_models.token_count import count_tokens

if count_tokens("hello world") != 2 or importlib.util.find_spec("pytest") is not None:
    raise SystemExit("bundled kernel imports or dependency exclusions failed")
distributions = []
for dist in metadata.distributions():
    if not Path(str(dist.locate_file(""))).resolve().is_relative_to(site):
        raise SystemExit(f"distribution is outside bundled site-packages: {dist.name}")
    if not dist.name or not dist.version:
        raise SystemExit(f"distribution metadata is missing a name or version: {dist.locate_file('')}")
    distributions.append([dist.name, dist.version, dist.requires or []])
print(json.dumps(distributions))
"""


def audit_runtime(
    commands: Commands, bundle: Path, environment: Mapping[str, str], kernel_version: str
) -> None:
    exported = commands.output_of(
        "uv",
        "export",
        "--frozen",
        "--no-dev",
        "--no-emit-project",
        "--no-emit-package",
        KERNEL,
        "--no-hashes",
        "--format",
        "requirements-txt",
    ).stdout
    expected = {KERNEL: kernel_version, **locked_versions(exported)}
    distributions = _distributions_in(commands, bundle, environment)
    installed: dict[str, str] = {
        canonicalize_name(name): version for name, version, _ in distributions
    }
    require(
        installed == expected and len(installed) == len(distributions),
        f"bundled dependency closure differs from the UI lock: {installed} != {expected}",
    )
    for name, _, dependencies in distributions:
        _require_satisfied(name, dependencies, installed)


def locked_versions(exported: str) -> dict[str, str]:
    versions: dict[str, str] = {}
    for line in exported.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        pin = Requirement(line)
        specifiers = list(pin.specifier)
        require(
            not pin.url
            and len(specifiers) == 1
            and specifiers[0].operator == "=="
            and "*" not in specifiers[0].version,
            f"runtime lock contains an unpinned requirement: {line}",
        )
        if pin.marker is None or pin.marker.evaluate():
            versions[canonicalize_name(pin.name)] = specifiers[0].version
    return versions


def _distributions_in(
    commands: Commands, bundle: Path, environment: Mapping[str, str]
) -> list[Distribution]:
    runtime = bundle / "Contents/Resources/python"
    audit = commands.output_of(
        runtime / "bin/python3",
        "-B",
        "-s",
        "-P",
        "-c",
        AUDIT_RUNTIME,
        site_packages(runtime),
        environment={**environment, "PYTHONHOME": str(runtime)},
        timeout=60,
    )
    return json.loads(audit.stdout)


def _require_satisfied(name: str, dependencies: list[str], installed: Mapping[str, str]) -> None:
    extras = KERNEL_EXTRAS if canonicalize_name(name) == KERNEL else ("",)
    for dependency in dependencies:
        requirement = Requirement(dependency)
        marker = requirement.marker
        if marker and not any(marker.evaluate({"extra": extra}) for extra in extras):
            continue
        version = installed.get(canonicalize_name(requirement.name))
        require(
            version is not None and requirement.specifier.contains(version, prereleases=True),
            f"unsatisfied bundled requirement: {name} needs {dependency}",
        )

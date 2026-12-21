#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# Install the substrate beside this checkout into the app's .venv, and check what was installed.
#
# The check compares every file of every package with its source, and refuses an editable install, an
# install from another folder and a package outside the .venv. What it found is written to
# .venv/substrate-install.json and .venv/substrate-kernel-refresh.json.
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ui_root="$(cd -- "$script_dir/../.." && pwd)"
python_version="$(cat "$ui_root/.python-version")"

uv sync \
  --project "$ui_root" \
  --python "$python_version" \
  --reinstall-package substrate-kernel

"$ui_root/.venv/bin/python" -I - "$ui_root" <<'PY'
from __future__ import annotations

import hashlib
import importlib.metadata
import importlib.util
import json
import subprocess
import sys
import sysconfig
import tomllib
from pathlib import Path
from urllib.parse import unquote, urlparse

ui_root = Path(sys.argv[1]).resolve()
venv_root = (ui_root / ".venv").resolve()
if Path(sys.prefix).resolve() != venv_root:
    raise SystemExit(f"verification interpreter is outside the UI venv: {sys.prefix}")

site_packages = {
    Path(path).resolve()
    for key, path in sysconfig.get_paths().items()
    if key in {"purelib", "platlib"} and path
}
site_packages = {path for path in site_packages if path == venv_root or venv_root in path.parents}
if not site_packages:
    raise SystemExit(f"UI venv has no site-packages directory: {venv_root}")


def require_under(path: Path, roots: set[Path], description: str) -> None:
    resolved = path.resolve()
    if not any(resolved == root or root in resolved.parents for root in roots):
        raise SystemExit(f"{description} is outside the UI venv site-packages: {resolved}")


with (ui_root / "pyproject.toml").open("rb") as pyproject_file:
    pyproject = tomllib.load(pyproject_file)
pin = pyproject.get("tool", {}).get("uv", {}).get("sources", {}).get("substrate-kernel")
if not isinstance(pin, dict) or not isinstance(pin.get("path"), str):
    raise SystemExit("substrate-kernel must have a local path pin in the UI pyproject.toml")
if pin.get("editable", False):
    raise SystemExit("substrate-kernel UI pin must be non-editable")

source_root = (ui_root / pin["path"]).resolve()
with (source_root / "pyproject.toml").open("rb") as source_project_file:
    source_project = tomllib.load(source_project_file)
package_paths = source_project["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"]
source_packages = {Path(path).name: source_root / path for path in package_paths}
for source_package in source_packages.values():
    if not source_package.is_dir():
        raise SystemExit(f"selected source package is missing: {source_package}")


def package_files(root: Path) -> dict[str, bytes]:
    files: dict[str, bytes] = {}
    for path in sorted(root.rglob("*")):
        if not path.is_file() or "__pycache__" in path.parts or path.suffix == ".pyc":
            continue
        files[path.relative_to(root).as_posix()] = path.read_bytes()
    return files


def content_digest(files: dict[str, bytes]) -> str:
    digest = hashlib.sha256()
    for relative_path, contents in sorted(files.items()):
        encoded_path = relative_path.encode("utf-8")
        digest.update(len(encoded_path).to_bytes(8, "big"))
        digest.update(encoded_path)
        digest.update(len(contents).to_bytes(8, "big"))
        digest.update(contents)
    return digest.hexdigest()


source_files = {name: package_files(folder) for name, folder in source_packages.items()}
source_inputs = {
    f"{path}/{name}": data
    for path in package_paths
    for name, data in source_files[Path(path).name].items()
}
input_names = {"pyproject.toml", "LICENSE"}
project = source_project.get("project", {})
readme = project.get("readme")
if isinstance(readme, str):
    input_names.add(readme)
elif isinstance(readme, dict) and "file" in readme:
    input_names.add(readme["file"])
license_spec = project.get("license")
if isinstance(license_spec, dict) and "file" in license_spec:
    input_names.add(license_spec["file"])
for pattern in project.get("license-files", ["LICEN[CS]E*", "COPYING*", "NOTICE*", "AUTHORS*"]):
    input_names.update(path.relative_to(source_root).as_posix() for path in source_root.glob(pattern)
                       if path.is_file())
for name in sorted(input_names):
    source_inputs[name] = (source_root / name).read_bytes()
try:
    git_root = subprocess.run(
        ["git", "-C", str(source_root), "rev-parse", "--show-toplevel"],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    revision = "unavailable"
    if Path(git_root).resolve() == source_root:
        revision = subprocess.run(
            ["git", "-C", str(source_root), "rev-parse", "--verify", "HEAD"],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
except (OSError, subprocess.CalledProcessError):
    revision = "unavailable"

distribution = importlib.metadata.distribution("substrate-kernel")
metadata_files = distribution.files or ()
direct_url_file = next(
    (path for path in metadata_files if path.as_posix().endswith(".dist-info/direct_url.json")),
    None,
)
if direct_url_file is None:
    raise SystemExit("installed substrate-kernel has no dist-info/direct_url.json file")
require_under(
    Path(distribution.locate_file(direct_url_file)),
    site_packages,
    "substrate-kernel distribution metadata",
)
direct_url = distribution.read_text("direct_url.json")
if direct_url is None:
    raise SystemExit("installed substrate-kernel has no direct_url.json provenance")
source_record = json.loads(direct_url)
source_url = source_record.get("url", "")
parsed_url = urlparse(source_url)
if parsed_url.scheme != "file":
    raise SystemExit(f"installed substrate-kernel is not sourced from a local directory: {source_url}")
installed_source = Path(unquote(parsed_url.path)).resolve()
if installed_source != source_root:
    raise SystemExit(
        f"installed substrate-kernel source differs from UI pin: {installed_source} != {source_root}"
    )
editable = source_record.get("dir_info", {}).get("editable", False)
if editable:
    raise SystemExit("installed substrate-kernel is editable")


def installed_folder(package: str) -> Path:
    spec = importlib.util.find_spec(package)
    if spec is None or spec.origin is None:
        raise SystemExit(f"cannot locate installed package {package}")
    folder = Path(spec.origin).resolve().parent
    require_under(folder, site_packages, f"{package} package import")
    return folder


def require_current(package: str, source: dict[str, bytes], installed: dict[str, bytes]) -> None:
    if source == installed:
        return
    missing = sorted(source.keys() - installed.keys())
    extra = sorted(installed.keys() - source.keys())
    changed = sorted(
        path for path in source.keys() & installed.keys() if source[path] != installed[path]
    )
    raise SystemExit(
        f"installed substrate-kernel content is stale in {package}; "
        f"missing={missing[:10]}, extra={extra[:10]}, changed={changed[:10]}"
    )


installed_packages = {name: installed_folder(name) for name in source_packages}
installed_files = {name: package_files(folder) for name, folder in installed_packages.items()}
for name in source_packages:
    require_current(name, source_files[name], installed_files[name])
source_digests = {name: content_digest(files) for name, files in source_files.items()}
installed_digests = {name: content_digest(files) for name, files in installed_files.items()}

dist_info = Path(distribution.locate_file(direct_url_file)).resolve().parent
distribution_metadata = package_files(dist_info)
for name in distribution_metadata:
    require_under(dist_info / name, site_packages, "substrate-kernel distribution metadata")
for required in ("METADATA", "WHEEL", "RECORD", "direct_url.json"):
    if required not in distribution_metadata:
        raise SystemExit(f"installed substrate-kernel is missing dist-info/{required}")
distribution_contents = {
    f"{package}/{name}": data
    for package, files in installed_files.items()
    for name, data in files.items()
}
distribution_contents.update(
    {f"{dist_info.name}/{name}": data for name, data in distribution_metadata.items()}
)
for entry in metadata_files:
    path = Path(distribution.locate_file(entry))
    require_under(path, {venv_root}, "substrate-kernel distribution file")
    distribution_contents[entry.as_posix()] = path.read_bytes()

provenance = {
    "distribution": "substrate-kernel",
    "version": distribution.version,
    "selected_source": str(source_root),
    "source_package": str(source_packages["substrate"]),
    "source_content_sha256": source_digests["substrate"],
    "packages_sha256": installed_digests,
    "source_git_revision": revision,
    "source_input_files": sorted(source_inputs),
    "source_inputs_sha256": content_digest(source_inputs),
    "installed_package": str(installed_packages["substrate"]),
    "ui_venv": str(venv_root),
    "site_packages": sorted(str(path) for path in site_packages),
    "installed_content_sha256": installed_digests["substrate"],
    "installed_metadata_files": sorted(distribution_metadata),
    "installed_metadata_sha256": content_digest(distribution_metadata),
    "installed_distribution_files": sorted(distribution_contents),
    "installed_distribution_content_sha256": content_digest(distribution_contents),
    "distribution_direct_url": source_record,
    "editable": editable,
}
provenance_path = ui_root / ".venv" / "substrate-install.json"
serialized = json.dumps(provenance, indent=2, sort_keys=True) + "\n"
provenance_path.write_text(serialized)
(venv_root / "substrate-kernel-refresh.json").write_text(serialized)
print(f"verified substrate-kernel {distribution.version}: {', '.join(source_packages)}")
print(f"non-editable distribution provenance: {provenance_path}")
PY

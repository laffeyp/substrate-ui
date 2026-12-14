#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ui_root="$(cd -- "$script_dir/.." && pwd)"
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
source_package = source_root / "src" / "substrate"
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


source_files = package_files(source_package)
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

spec = importlib.util.find_spec("substrate")
if spec is None or spec.origin is None:
    raise SystemExit("cannot locate installed substrate package")
installed_package = Path(spec.origin).resolve().parent
require_under(installed_package, site_packages, "substrate package import")
installed_files = package_files(installed_package)
source_digest = content_digest(source_files)
installed_digest = content_digest(installed_files)
if source_files != installed_files:
    missing = sorted(source_files.keys() - installed_files.keys())
    extra = sorted(installed_files.keys() - source_files.keys())
    changed = sorted(
        path for path in source_files.keys() & installed_files.keys()
        if source_files[path] != installed_files[path]
    )
    raise SystemExit(
        "installed substrate-kernel content is stale; "
        f"missing={missing[:10]}, extra={extra[:10]}, changed={changed[:10]}"
    )

provenance = {
    "distribution": "substrate-kernel",
    "version": distribution.version,
    "selected_source": str(source_root),
    "source_package": str(source_package),
    "source_content_sha256": source_digest,
    "installed_package": str(installed_package),
    "ui_venv": str(venv_root),
    "site_packages": sorted(str(path) for path in site_packages),
    "installed_content_sha256": installed_digest,
    "distribution_direct_url": source_record,
    "editable": editable,
}
provenance_path = ui_root / ".venv" / "substrate-kernel-refresh.json"
provenance_path.write_text(json.dumps(provenance, indent=2, sort_keys=True) + "\n")
print(f"verified substrate-kernel {distribution.version}: {source_digest}")
print(f"non-editable distribution provenance: {provenance_path}")
PY

#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# Make the Python runtime that the packed app carries: build/python/ and build/python-native/.
#
# The interpreter is a release of python-build-standalone, pinned by PY_VER and PY_TAG. The version
# is that of the app's .venv, and the script stops when the two differ.
#
# The kernel is a wheel built from ../substrate. From a clean checkout it is built from HEAD. With
# uncommitted work it is built from the working tree, so that the work can be tried in a packed app;
# the runtime is then marked VERIFICATION_BUILD, and release.sh refuses it. The other packages are
# the pins of uv.lock, and pip resolves nothing.
#
# What is made small, and what is not:
#   - The standard library and the pure Python packages each become one zip, with their bytecode
#     beside them, because zipimport reads bytecode only there. Bytecode is made beforehand: a file
#     written inside a signed bundle breaks its seal, so Python can keep none at run time. It is
#     never checked against the time of its source.
#   - A package with a compiled extension stays a folder, because zipimport cannot load one. The
#     kernel's packages stay folders too: they ship data that they read by a path.
#
# Every module of the kernel is then imported against the runtime, without the test helpers, which
# need pytest. What cannot be imported here would fail the app's first turn.
#
# Apple allows no Mach-O code in Contents/Resources. Each such file moves to build/python-native/,
# which ships as Contents/Frameworks/python-native/, and a relative link stays at its old path. bin/
# and lib/ stay side by side there, so that the interpreter finds libpython, and no folder has a dot
# in its name, because codesign takes such a folder for a bundle. Tcl/Tk is left out.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$REPO/build/python"

PY_TAG="20260414"
PY_VER="3.14.4"
PY_MINOR="${PY_VER%.*}"
PY_NODOT="${PY_MINOR/./}"
ARCH="aarch64-apple-darwin"
FLAVOR="install_only_stripped"
ASSET="cpython-${PY_VER}+${PY_TAG}-${ARCH}-${FLAVOR}.tar.gz"
URL="https://github.com/astral-sh/python-build-standalone/releases/download/${PY_TAG}/${ASSET}"

UI_PY="$REPO/.venv/bin/python"
if [ ! -x "$UI_PY" ]; then
  echo "[fetch-python-runtime] UI interpreter missing: $UI_PY. Prepare the pinned UI environment first." >&2
  exit 1
fi
DEV_PY_VER="$("$UI_PY" -I -c 'import platform; print(platform.python_version())')"
if [ "$DEV_PY_VER" != "$PY_VER" ]; then
  echo "[fetch-python-runtime] source mode runs Python $DEV_PY_VER; this script bundles $PY_VER. Update PY_VER/PY_TAG to match." >&2
  exit 1
fi

SUBSTRATE_REPO="$(cd "$REPO/../substrate" && pwd)"

KERNEL_COMMIT="$(git -C "$SUBSTRATE_REPO" rev-parse HEAD)"
KERNEL_VERSION="$(grep -E '^version = ' "$SUBSTRATE_REPO/pyproject.toml" | cut -d'"' -f2)"
KERNEL_DIRTY="$(git -C "$SUBSTRATE_REPO" status --porcelain -- src/ example_topologies/ pyproject.toml)"
KERNEL_PACKAGE_NAMES="$("$UI_PY" -I -c 'import pathlib, sys, tomllib; project = tomllib.loads(pathlib.Path(sys.argv[1]).read_text()); print(*(pathlib.Path(path).name for path in project["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"]))' "$SUBSTRATE_REPO/pyproject.toml")"
read -r -a KERNEL_PACKAGES <<< "$KERNEL_PACKAGE_NAMES"
WHEEL_TMP="$(mktemp -d -t substrate-wheel-XXXXXX)"
if [ -z "$KERNEL_DIRTY" ]; then
  mkdir -p "$WHEEL_TMP/src"
  git -C "$SUBSTRATE_REPO" archive --format=tar HEAD | tar -x -C "$WHEEL_TMP/src"
  ( cd "$WHEEL_TMP/src" && uv build --wheel --quiet -o "$WHEEL_TMP/dist" )
  KERNEL_RELEASABLE=true
else
  echo "[fetch-python-runtime] VERIFICATION BUILD: ../substrate has uncommitted kernel changes; building from the working tree. Not releasable:" >&2
  echo "$KERNEL_DIRTY" >&2
  ( cd "$SUBSTRATE_REPO" && uv build --wheel --quiet -o "$WHEEL_TMP/dist" )
  KERNEL_RELEASABLE=false
fi
KERNEL_WHEEL="$(ls "$WHEEL_TMP"/dist/*.whl)"

echo "[fetch-python-runtime] target: $OUT"
echo "[fetch-python-runtime] runtime: $ASSET"
echo "[fetch-python-runtime] substrate: kernel $KERNEL_VERSION at ${KERNEL_COMMIT:0:12} (releasable: $KERNEL_RELEASABLE)"

rm -rf "$OUT"
mkdir -p "$OUT"

TARBALL="$(mktemp -t pbs-XXXXXX).tar.gz"
trap 'rm -rf "$TARBALL" "$WHEEL_TMP"' EXIT
curl -fL --retry 3 --retry-delay 2 -o "$TARBALL" "$URL"
tar -xzf "$TARBALL" -C "$OUT" --strip-components=1

PY="$OUT/bin/python3"
[ -x "$PY" ] || { echo "[fetch-python-runtime] extracted tree missing bin/python3" >&2; exit 1; }

REQS="$(mktemp -t substrate-reqs-XXXXXX).txt"
( cd "$REPO" && uv export --frozen --no-dev --no-emit-project \
    --no-emit-package substrate-kernel --no-hashes --format requirements-txt ) > "$REQS"
echo "[fetch-python-runtime] locked requirements: $(grep -c '==' "$REQS") pins from $REPO/uv.lock"
"$PY" -m pip install --no-cache-dir --no-deps -r "$REQS"
"$PY" -m pip install --no-cache-dir --no-deps "$KERNEL_WHEEL"
printf '{"commit": "%s", "version": "%s", "releasable": %s}\n' \
  "$KERNEL_COMMIT" "$KERNEL_VERSION" "$KERNEL_RELEASABLE" > "$OUT/KERNEL_SOURCE"
if [ "$KERNEL_RELEASABLE" != true ]; then
  echo "verification build: uncommitted kernel changes on top of $KERNEL_COMMIT" > "$OUT/VERIFICATION_BUILD"
fi
"$PY" -m pip check
rm -f "$REQS"

SP="$OUT/lib/python${PY_MINOR}/site-packages"
rm -rf "$SP/pip" "$SP"/pip-*.dist-info
find "$OUT" -type d -name "__pycache__" -prune -exec rm -rf {} + 2>/dev/null
find "$OUT" -type d \( -name "tests" -o -name "test" \) -prune -exec rm -rf {} + 2>/dev/null

STDLIB="$OUT/lib/python${PY_MINOR}"
"$PY" -m compileall -q -b -j 0 --invalidation-mode unchecked-hash -x "/(test|tests|idlelib|turtledemo)/" "$STDLIB" >/dev/null || true
( cd "$STDLIB" && zip -q -r "$OUT/lib/python${PY_NODOT}.zip" . \
    -x "site-packages/*" "lib-dynload/*" "*__pycache__/*" \
       "test/*" "tests/*" "idlelib/*" "turtledemo/*" )
for entry in "$STDLIB"/*; do
  case "${entry##*/}" in site-packages|lib-dynload) continue ;; esac
  rm -rf "$entry"
done
find "$STDLIB" -maxdepth 1 -type f -name "*.py" -delete 2>/dev/null

KEEP="$(mktemp -d)"
LOOSE=("${KERNEL_PACKAGES[@]}")
for entry in "$SP"/*; do
  name="$(basename "$entry")"
  case "$name" in *.dist-info|*.pth|__pycache__) continue ;; esac
  case " ${KERNEL_PACKAGES[*]} " in *" $name "*) continue ;; esac
  if [ -n "$(find "$entry" \( -name '*.so' -o -name '*.dylib' \) -print -quit)" ]; then
    LOOSE+=("$name")
  fi
done
echo "[fetch-python-runtime] loose on disk: ${LOOSE[*]}"
for name in "${LOOSE[@]}"; do
  mv "$SP/$name" "$KEEP/$name"
done
mv "$SP"/substrate_kernel-*.dist-info "$KEEP/"
"$PY" -m compileall -q -b -j 0 --invalidation-mode unchecked-hash "$SP" >/dev/null || true
( cd "$SP" && zip -q -r ./_bundle.zip . -x "_bundle.zip" )
for entry in "$SP"/*; do
  [ "${entry##*/}" = "_bundle.zip" ] && continue
  rm -rf "$entry"
done
for name in "${LOOSE[@]}"; do
  mv "$KEEP/$name" "$SP/$name"
done
mv "$KEEP"/substrate_kernel-*.dist-info "$SP/"
rmdir "$KEEP"
echo "_bundle.zip" > "$SP/_bundle.pth"
if unzip -Z1 "$SP/_bundle.zip" | grep -qE '\.(so|dylib)$'; then
  echo "[fetch-python-runtime] compiled extension inside _bundle.zip:" >&2
  unzip -Z1 "$SP/_bundle.zip" | grep -E '\.(so|dylib)$' >&2
  exit 1
fi

SIZE="$(du -sh "$OUT" | awk '{print $1}')"
COUNT="$(find "$OUT" -type f | wc -l | tr -d ' ')"
echo "[fetch-python-runtime] ready — $SIZE, $COUNT files at $OUT"
"$PY" -I -c "import substrate, msgspec, rich, click, pygments; import ulid; from markdown_it import MarkdownIt; import rfc8785; print('imports ok:', substrate.__file__)"
"$PY" -I -c "from substrate_language_models.token_count import count_tokens; n = count_tokens('hello world'); assert n == 2, n; print('token count ok: hello world =', n)"

"$PY" -I -B - "$SP" "${KERNEL_PACKAGES[@]}" <<'IMPORT_GATE'
import importlib
import pkgutil
import sys
from importlib.util import find_spec
from pathlib import Path

site, packages = Path(sys.argv[1]).resolve(), sys.argv[2:]
for package in packages:
    expected = site / package
    spec = find_spec(package)
    if spec is None or spec.origin is None or Path(spec.origin).resolve().parent != expected:
        origin = spec.origin if spec is not None else None
        sys.exit(f'[fetch-python-runtime] expected bundled {package} under {expected}, found {origin}')
if find_spec('pytest') is not None:
    sys.exit('[fetch-python-runtime] pytest is present in the bundled runtime')

failed = []


def is_test_helper(module):
    parts = module.split('.')
    return parts[-1] == 'testing_support' or (
        parts[0] == 'substrate_testing' and parts[1] != 'conformance'
    )


def check_package(package):
    checked = 0
    for member in pkgutil.iter_modules(package.__path__, package.__name__ + '.'):
        if is_test_helper(member.name) or member.name.endswith('.__main__'):
            continue
        checked += 1
        try:
            module = importlib.import_module(member.name)
        except Exception as error:
            failed.append((member.name, type(error).__name__ + ': ' + str(error)))
        else:
            if member.ispkg:
                checked += check_package(module)
    return checked


checked = sum(check_package(importlib.import_module(package)) for package in packages)
if failed:
    sys.stderr.write('[fetch-python-runtime] REACHABLE-IMPORT GATE FAILED:\n')
    for name, why in failed:
        sys.stderr.write('  ' + name + ' -> ' + why + '\n')
    sys.exit(1)
print('[fetch-python-runtime] import gate ok (' + str(checked) + ' modules)')
IMPORT_GATE

find "$OUT" -type d -name "__pycache__" -prune -exec rm -rf {} + 2>/dev/null || true

PYTHONDONTWRITEBYTECODE=1 "$PY" -m compileall -q -j 0 --invalidation-mode unchecked-hash "${LOOSE[@]/#/$SP/}" >/dev/null
echo "[fetch-python-runtime] precompiled: $(find "$OUT" -name '*.pyc' | wc -l | tr -d ' ') .pyc files (plus those inside the zips)"

NATIVE="$REPO/build/python-native"
rm -rf "$NATIVE"
find "$OUT/lib" -maxdepth 1 \( -name 'libtcl*' -o -name 'libtk*' -o -name 'tcl9*' -o -name 'tk9*' -o -name 'thread*' -o -name 'itcl*' -o -name 'tcl8*' -o -name 'tk8*' \) -exec rm -rf {} +
find "$OUT" -name '_tkinter*.so' -delete
"$PY" - "$OUT" "$NATIVE" <<'PYEOF'
import os, re, subprocess, sys
from pathlib import Path
out, native = Path(sys.argv[1]), Path(sys.argv[2])
moved = 0
for f in sorted(p for p in out.rglob("*") if p.is_file() and not p.is_symlink()):
    head = f.open("rb").read(4)
    if head not in (b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe", b"\xfe\xed\xfa\xcf"):
        continue
    rel = f.relative_to(out)
    nrel = Path(re.sub(r"^lib/python\d+\.\d+/", "", rel.as_posix()))
    dest = native / nrel
    dest.parent.mkdir(parents=True, exist_ok=True)
    os.replace(f, dest)
    link_dir = Path("Contents/Resources/python") / rel.parent
    target = os.path.relpath(Path("Contents/Frameworks/python-native") / nrel, link_dir)
    os.symlink(target, f)
    moved += 1
print(f"[fetch-python-runtime] moved {moved} Mach-O files to build/python-native (symlinked from Resources)")
PYEOF

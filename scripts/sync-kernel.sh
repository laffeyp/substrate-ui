#!/bin/bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# Run from a terminal outside Substrate. Successful replacement restarts the app.
# SUBSTRATE_APP selects the install name. SUBSTRATE_APPLICATIONS_DIR selects its parent.
set -euo pipefail

repo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
exec "$repo/.venv/bin/python" -I -B - "$repo" "$@" <<'PY'
import email
import fcntl
import hashlib
import http.client
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import tomllib
import uuid
from contextlib import ExitStack
from pathlib import Path
from urllib.parse import unquote, urlsplit

REPO = Path(sys.argv[1])
KERNEL = (REPO / "../substrate").resolve()
SHIPPING = (
    ":(top,glob)*.py", "topologies", "launch", "backend", "command_line",
    "electron", "web", "harness", "scripts", "build", "electron-builder.config.js",
    "package.json", "package-lock.json", ".npmrc", ".node-version", ".nvmrc",
    ".python-version", "pyproject.toml", "uv.lock", "setup.cfg", "mypy.ini",
    "eslint.config.mjs", "eslint-suppressions.json", "tsconfig.json", "vite.config.ts",
    ".gitignore", ".gitattributes",
)
GENERATED = (
    "build/python", "build/python-native", "web/dist", "harness/.scratch",
    "harness/shakeout/.scratch",
)
QUIT_TIMEOUT = 60
START_TIMEOUT = 45


class UpdateError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise UpdateError(message)


def run(*args, capture=False, env=None, timeout=None):
    try:
        return subprocess.run(
            args, cwd=REPO, env=env, timeout=timeout, check=True,
            text=True, errors="surrogateescape", capture_output=capture,
        )
    except subprocess.CalledProcessError as error:
        details = (error.stderr or error.stdout or "").strip()
        suffix = f": {details}" if details else ""
        command = " ".join(str(arg) for arg in args[:3] if not str(arg).startswith("-"))
        raise UpdateError(f"{command} exited {error.returncode}{suffix}") from error


def read_json(path):
    return json.loads(path.read_bytes())


def commit(repo):
    return run("git", "-C", repo, "rev-parse", "HEAD", capture=True).stdout.strip()


def clean_ui(head):
    require(commit(REPO) == head, "UI HEAD changed during the update")
    tagged = run("git", "ls-files", "-vz", "--", *SHIPPING, capture=True).stdout
    require(
        not any(item.startswith(("S ", "s ")) or item[:1].islower() for item in tagged.split("\0")),
        "shipping inputs have skip-worktree or assume-unchanged flags",
    )
    status = run(
        "git", "status", "--porcelain=v1", "-z", "--untracked-files=all",
        "--ignored=matching", "--", *SHIPPING, capture=True,
    ).stdout
    dirty = []
    for row in filter(None, status.split("\0")):
        path = row[3:].rstrip("/")
        if row.startswith("!! "):
            first = path.split("/", 1)[0]
            scoped = first in SHIPPING[1:] or (first == path and path.endswith(".py"))
            if (
                not scoped
                or any(path == root or path.startswith(root + "/") for root in GENERATED)
                or "__pycache__" in Path(path).parts
                or Path(path).suffix in {".pyc", ".pyo"}
                or Path(path).name == ".DS_Store"
            ):
                continue
        dirty.append(row)
    require(not dirty, "UI shipping inputs differ from HEAD:\n" + "\n".join(dirty))


def plist(bundle):
    require(bundle.is_dir() and not bundle.is_symlink(), f"expected a complete .app: {bundle}")
    with (bundle / "Contents/Info.plist").open("rb") as info:
        return plistlib.load(info)


def version_parts(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", value),
            f"invalid bundle build version: {value!r}")
    parts = [int(part) for part in value.split(".")]
    while len(parts) > 1 and parts[-1] == 0:
        parts.pop()
    return tuple(parts)


def bundle_identity(info, identity, ui_version, head):
    for key, expected in (
        ("CFBundleIdentifier", identity["appId"]),
        ("CFBundleName", identity["productName"]),
        ("CFBundleExecutable", identity["executableName"]),
        ("CFBundleShortVersionString", ui_version),
        ("SubstrateUICommit", head),
    ):
        require(info.get(key) == expected,
                f"{key} mismatch: expected {expected!r}, got {info.get(key)!r}")
    schemes = {
        scheme for row in info.get("CFBundleURLTypes", [])
        for scheme in row.get("CFBundleURLSchemes", [])
    }
    require(identity["scheme"] in schemes, "bundle is missing the selected install's URL scheme")
    return version_parts(info.get("CFBundleVersion"))


def signing_identity(build_env):
    configured = run(
        "node", "-p", "require('./electron-builder.config.js').mac.identity",
        capture=True, env=build_env,
    ).stdout.strip()
    require(re.fullmatch(r".+ \([A-Z0-9]{10}\)", configured),
            "packaging config has no expected Developer ID identity")
    return configured, configured[-11:-1]


def signature(bundle, identity, signing):
    name, team = signing
    run("codesign", "--verify", "--deep", "--strict",
        "-R", f'=anchor apple generic and certificate leaf[subject.OU] = "{team}"', bundle,
        timeout=60)
    details = run("codesign", "--display", "--verbose=4", bundle, capture=True, timeout=10)
    lines = (details.stdout + details.stderr).splitlines()
    require(f"Identifier={identity['appId']}" in lines, f"unexpected signing identifier: {bundle}")
    require(f"Authority=Developer ID Application: {name}" in lines and f"TeamIdentifier={team}" in lines,
            f"unexpected Developer ID or TeamIdentifier: {bundle}")
    require(any(re.search(r"flags=0x[0-9a-f]+\([^)]*\bruntime\b", line) for line in lines),
            f"signature lacks hardened runtime: {bundle}")
    hashes = [line.removeprefix("CDHash=") for line in lines if line.startswith("CDHash=")]
    require(len(hashes) == 1 and re.fullmatch(r"[0-9a-fA-F]+", hashes[0]),
            f"signature has no code directory hash: {bundle}")
    return hashes[0]


def package_digest(package):
    require((package / "__init__.py").is_file(), f"substrate package missing: {package}")
    digest = hashlib.sha256()
    for path in sorted(package.rglob("*"), key=lambda path: path.relative_to(package).as_posix()):
        if not path.is_file() or "__pycache__" in path.parts or path.suffix == ".pyc":
            continue
        relative = path.relative_to(package).as_posix().encode()
        contents = path.read_bytes()
        for data in (relative, contents):
            digest.update(len(data).to_bytes(8, "big"))
            digest.update(data)
    return digest.hexdigest()


def site_packages(runtime):
    sites = list(runtime.glob("lib/python*/site-packages"))
    require(len(sites) == 1 and sites[0].resolve().is_relative_to(runtime.resolve()),
            f"expected one bundled site-packages: {runtime}")
    return sites[0]


def wheel_packages():
    project = tomllib.loads((KERNEL / "pyproject.toml").read_text())
    return project["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"]


def bundled_digests(runtime, packages):
    site = site_packages(runtime)
    return {package: package_digest(site / package) for package in packages}


def wheel_provenance(runtime, version):
    site = site_packages(runtime)
    infos = list(site.glob("substrate_kernel-*.dist-info"))
    require(len(infos) == 1 and infos[0].resolve().is_relative_to(site.resolve()),
            f"expected one bundled substrate-kernel dist-info: {runtime}")
    info = infos[0]
    metadata = email.message_from_bytes((info / "METADATA").read_bytes())
    require(metadata["Name"] == "substrate-kernel" and metadata["Version"] == version,
            f"unexpected substrate-kernel metadata: {info}")
    require(all((info / filename).stat().st_size > 0 for filename in ("WHEEL", "RECORD")),
            f"incomplete wheel metadata: {info}")
    direct = read_json(info / "direct_url.json")
    uri = urlsplit(direct["url"])
    wheel = Path(unquote(uri.path)).name
    digest = direct.get("archive_info", {}).get("hashes", {}).get("sha256", "")
    require(uri.scheme == "file" and not uri.netloc and uri.path.startswith("/")
            and wheel.startswith("substrate_kernel-") and wheel.endswith(".whl")
            and "dir_info" not in direct and "vcs_info" not in direct
            and re.fullmatch(r"[0-9a-f]{64}", digest),
            f"substrate-kernel did not come from a hashed local wheel: {info}")
    legacy_hash = direct["archive_info"].get("hash")
    require(legacy_hash in (None, "sha256=" + digest), f"wheel hash records disagree: {info}")
    return wheel, digest


def verification_marker(source):
    return (f"local kernel update verification build: {source['commit']} "
            f"wheel sha256={source['wheel_sha256']}\n")


def stamp_runtime(runtime, kernel_head):
    refresh = read_json(REPO / ".venv/substrate-kernel-refresh.json")
    recorded = read_json(runtime / "KERNEL_SOURCE")
    project = tomllib.loads((REPO / "pyproject.toml").read_text())
    pin = project["tool"]["uv"]["sources"]["substrate-kernel"]
    require((REPO / pin["path"]).resolve() == KERNEL and not pin.get("editable", False)
            and refresh["distribution"] == "substrate-kernel"
            and Path(refresh["selected_source"]) == KERNEL and refresh["editable"] is False,
            "local kernel refresh did not select the non-editable sibling library")
    version = tomllib.loads((KERNEL / "pyproject.toml").read_text())["project"]["version"]
    require(commit(KERNEL) == kernel_head == recorded["commit"]
            and version == recorded["version"] == refresh["version"],
            "kernel changed or the runtime did not build the refreshed revision/version")
    local = {Path(path).name: package_digest(KERNEL / path) for path in wheel_packages()}
    bundled = bundled_digests(runtime, local)
    require(bundled == refresh["packages_sha256"] == local,
            "runtime kernel files differ from the refreshed local source")
    wheel, wheel_hash = wheel_provenance(runtime, version)
    source = dict(recorded, releasable=False, packages_sha256=bundled,
                  wheel=wheel, wheel_sha256=wheel_hash)
    (runtime / "KERNEL_SOURCE").write_text(json.dumps(source, sort_keys=True) + "\n")
    (runtime / "VERIFICATION_BUILD").write_text(verification_marker(source))
    return source


def verify_bundle(bundle, identity, signing, ui_version, head, minimum_build, source):
    seal = signature(bundle, identity, signing)
    info = plist(bundle)
    require(bundle_identity(info, identity, ui_version, head) >= minimum_build,
            "candidate build version is older than the installed build")
    runtime = bundle / "Contents/Resources/python"
    require(read_json(runtime / "KERNEL_SOURCE") == source
            and (runtime / "VERIFICATION_BUILD").read_text() == verification_marker(source)
            and info.get("SubstrateKernelCommit") == source["commit"]
            and info.get("SubstrateKernelVersion") == source["version"]
            and info.get("SubstrateKernelReleasable") == "false",
            f"verification build provenance disagrees with the signed bundle: {bundle}")
    wheel, wheel_hash = wheel_provenance(runtime, source["version"])
    require((wheel, wheel_hash) == (source["wheel"], source["wheel_sha256"])
            and bundled_digests(runtime, source["packages_sha256"]) == source["packages_sha256"],
            f"wrong wheel or kernel content inside the signed bundle: {bundle}")
    return seal


# Execute against the packaged interpreter after native files have been relocated and signed.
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


def verify_runtime(bundle, env, source):
    from packaging.requirements import Requirement
    from packaging.utils import canonicalize_name

    runtime = bundle / "Contents/Resources/python"
    site = site_packages(runtime)
    exported = run(
        "uv", "export", "--frozen", "--no-dev", "--no-emit-project",
        "--no-emit-package", "substrate-kernel", "--no-hashes",
        "--format", "requirements-txt", capture=True,
    ).stdout
    expected = {"substrate-kernel": source["version"]}
    for line in exported.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        pin = Requirement(line)
        specs = list(pin.specifier)
        require(not pin.url and len(specs) == 1 and specs[0].operator == "=="
                and "*" not in specs[0].version, f"runtime lock contains an unpinned requirement: {line}")
        if pin.marker is None or pin.marker.evaluate():
            expected[canonicalize_name(pin.name)] = specs[0].version

    distributions = json.loads(run(
        runtime / "bin/python3", "-B", "-s", "-P", "-c", AUDIT_RUNTIME, site,
        capture=True, env=dict(env, PYTHONHOME=str(runtime)), timeout=60,
    ).stdout)
    installed = {canonicalize_name(name): version for name, version, _ in distributions}
    require(installed == expected and len(installed) == len(distributions),
            f"bundled dependency closure differs from the UI lock: {installed} != {expected}")
    for name, _, dependencies in distributions:
        extras = ("", "examples", "openai-compat") if canonicalize_name(name) == "substrate-kernel" else ("",)
        for dependency in dependencies:
            requirement = Requirement(dependency)
            if requirement.marker and not any(
                requirement.marker.evaluate({"extra": extra}) for extra in extras
            ):
                continue
            version = installed.get(canonicalize_name(requirement.name))
            require(version is not None and requirement.specifier.contains(version, prereleases=True),
                    f"unsatisfied bundled requirement: {name} needs {dependency}")


def find_candidate(output, identifier):
    matching = []
    for root, dirs, _ in os.walk(output):
        for dirname in dirs[:]:
            if dirname.endswith(".app"):
                dirs.remove(dirname)
                bundle = Path(root) / dirname
                if plist(bundle).get("CFBundleIdentifier") == identifier:
                    matching.append(bundle)
    require(len(matching) == 1, f"expected exactly one candidate for {identifier}, found {matching}")
    return matching[0]


QUIT_APP = """
ObjC.import("AppKit");
function run(argv) {
    const apps = ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications);
    for (const app of apps) {
        const url = app.bundleURL;
        if (!url.isNil() && ObjC.unwrap(url.URLByResolvingSymlinksInPath.path) === argv[0]) {
            if (!app.terminate) throw new Error("the selected application refused to quit");
        }
    }
}
"""


def app_commands(bundle):
    prefix = str(bundle) + "/Contents/"
    return [
        row.lstrip() for row in run("ps", "-axww", "-o", "command=", capture=True, timeout=5).stdout.splitlines()
        if row.lstrip().startswith(prefix)
    ]


def stop_app(bundle):
    deadline = time.monotonic() + QUIT_TIMEOUT
    if app_commands(bundle):
        run("osascript", "-l", "JavaScript", "-e", QUIT_APP, bundle, timeout=10)
    while app_commands(bundle):
        require(time.monotonic() < deadline, f"app process remains after {QUIT_TIMEOUT}s: {bundle}")
        time.sleep(1)


def healthy(port):
    conn = http.client.HTTPConnection("127.0.0.1", int(port), timeout=0.5)
    try:
        conn.request("GET", "/")
        return conn.getresponse().status == 200
    except (OSError, http.client.HTTPException):
        return False
    finally:
        conn.close()


def reopen_and_check(bundle, identity):
    log = Path.home() / "Library/Logs" / identity["productName"] / "substrate.log"
    before = log.stat() if log.is_file() else None
    executable = str(bundle / "Contents/MacOS" / identity["executableName"])
    spawn = str(bundle / "Contents/Resources/python/bin/python3")
    run("open", "-g", bundle, timeout=10)
    deadline = time.monotonic() + START_TIMEOUT
    while time.monotonic() < deadline:
        if log.is_file():
            with log.open("rb") as stream:
                now = os.fstat(stream.fileno())
                if before and (now.st_dev, now.st_ino) == (before.st_dev, before.st_ino):
                    stream.seek(before.st_size)
                tail = stream.read().decode(errors="replace")
            start = tail.rfind(" app boot ===")
            if start >= 0:
                tail = tail[start:]
                ready = re.search(r"\[electron\] server up on http://127\.0\.0\.1:([0-9]+)\b", tail)
                if ready and f"[electron] spawning server: {spawn} " in tail:
                    if any(line == executable or line.startswith(executable + " ")
                           for line in app_commands(bundle)) and healthy(ready[1]):
                        return
        time.sleep(0.25)
    raise UpdateError(f"reopened app did not become ready: {bundle}")


def smoke_environment(work, candidate, build_env):
    home = work / "smoke-home"
    home.mkdir()
    state = home / "state"
    state.mkdir()
    shell = Path(build_env.get("SHELL") or "/bin/zsh").name
    quoted_path = '"$SUBSTRATE_SMOKE_LOGIN_PATH_VALUE"'
    export = f"export PATH={quoted_path}"
    profile, restore = {
        "bash": (".bash_profile", export),
        "zsh": (".zlogin", export),
        "fish": (".config/fish/config.fish", f"set -gx PATH (string split -- : {quoted_path})"),
        "csh": (".login", f"setenv PATH {quoted_path}"),
        "tcsh": (".login", f"setenv PATH {quoted_path}"),
    }.get(shell, (".profile", export))
    startup = home / profile
    startup.parent.mkdir(parents=True, exist_ok=True)
    startup.write_text(restore + "\n")
    env = {
        key: value for key, value in build_env.items()
        if not key.startswith(("PYTHON", "XDG_", "SUBSTRATE_DAEMON_", "SUBSTRATE_TRACE_"))
        and key not in {"SMOKE_UNSIGNED", "ELECTRON_RUN_AS_NODE", "SUBSTRATE_BOOT_ID",
                        "BASH_ENV", "ENV", "ZDOTDIR"}
    }
    return dict(env, HOME=str(home), ZDOTDIR=str(home), SUBSTRATE_HOME=str(state),
                SMOKE_STATE=str(state), SMOKE_TARGET="packaged", SHAKEOUT_APP=str(candidate),
                SUBSTRATE_SMOKE_LOGIN_PATH_VALUE=build_env.get("PATH", os.defpath))


def swap_and_restart(installed, candidate, backup, identity, verify, expected_seal):
    incoming = candidate.stat()
    try:
        installed.rename(backup)
        candidate.rename(installed)
        require(verify(installed) == expected_seal, "installed candidate signature changed")
        reopen_and_check(installed, identity)
    except (Exception, KeyboardInterrupt) as failure:
        try:
            if os.path.lexists(backup):
                if os.path.lexists(installed):
                    require(os.path.samestat(installed.stat(), incoming),
                            f"install path was recreated: {installed}")
                    stop_app(installed)
                    installed.rename(candidate)
                backup.rename(installed)
        except (Exception, KeyboardInterrupt) as rollback:
            raise UpdateError(f"{failure}; rollback could not restore the original at {backup}: {rollback}") from rollback
        try:
            run("open", "-g", installed, timeout=10)
        except (Exception, KeyboardInterrupt) as reopen:
            raise UpdateError(f"{failure}; original kept at {installed}, reopen failed: {reopen}") from reopen
        raise UpdateError(f"{failure}; original kept at {installed}; reopen requested") from failure


def update(applications):
    require(len(sys.argv) == 2, "usage: scripts/sync-kernel.sh")
    identities = read_json(REPO / "electron/identity.json")
    name = os.environ.get("SUBSTRATE_APP") or "Substrate"
    matches = [(key, row) for key, row in identities.items() if row["productName"] == name]
    require(len(matches) == 1, f"no unique install record for SUBSTRATE_APP={name!r}")
    install, identity = matches[0]
    installed = applications / (name + ".app")
    head = commit(REPO)
    clean_ui(head)
    ui_version = read_json(REPO / "package.json")["version"]
    old_info = plist(installed)
    installed_build = bundle_identity(old_info, identity, ui_version, head)
    build_env = dict(os.environ, SUBSTRATE_INSTALL=install, SUBSTRATE_UI_COMMIT=head)
    signing = signing_identity(build_env)
    old_seal = signature(installed, identity, signing)
    old_directory = installed.stat()
    kernel_head = commit(KERNEL)

    with (
        tempfile.TemporaryDirectory(prefix="substrate-sync-") as temp,
        tempfile.TemporaryDirectory(prefix="substrate-smoke-", dir="/tmp") as smoke,
    ):
        work = Path(temp).resolve()
        hold = uuid.uuid4().hex
        sibling = applications / f".{name}.incoming-{hold}.app"
        backup = applications / f".{name}.backup-{hold}.app"
        output = work / "builder"
        staged = False
        try:
            print(f"sync-kernel: rebuilding {name} for UI {head}", flush=True)
            run("bash", "scripts/install-local-substrate.sh")
            run("npm", "run", "build")
            run("npm", "run", "pack:runtime")
            source = stamp_runtime(REPO / "build/python", kernel_head)
            clean_ui(head)
            run("npx", "--no-install", "electron-builder", "--mac", "--dir",
                "--config", "electron-builder.config.js", "-c.mac.notarize=false",
                "-c.forceCodeSigning=true", f"-c.directories.output={output}", "--publish", "never",
                env=build_env)
            candidate = find_candidate(output, identity["appId"])

            def verify(bundle):
                return verify_bundle(bundle, identity, signing, ui_version, head, installed_build, source)

            seal = verify(candidate)
            smoke_env = smoke_environment(Path(smoke).resolve(), candidate, build_env)
            verify_runtime(candidate, smoke_env, source)
            run("npm", "run", "smoke:packaged", env=smoke_env, timeout=420)
            require(not app_commands(candidate), f"candidate smoke left a process running: {candidate}")
            require(not os.path.lexists(sibling) and not os.path.lexists(backup),
                    "staging or backup path already exists")
            staged = True
            run("ditto", candidate, sibling)
            require(verify(sibling) == seal, "staged candidate signature differs from verified candidate")
            clean_ui(head)
            require(os.path.samestat(installed.stat(), old_directory) and plist(installed) == old_info
                    and signature(installed, identity, signing) == old_seal,
                    "installed bundle changed during the update")
            print(f"sync-kernel: candidate verified, stopping {installed}", flush=True)
            stop_app(installed)
            require(os.path.samestat(installed.stat(), old_directory),
                    "installed bundle changed while it was stopping")
            swap_and_restart(installed, sibling, backup, identity, verify, seal)
        finally:
            if staged and sibling.is_dir():
                shutil.rmtree(sibling)
        print(f"sync-kernel: {installed} is ready. Prior bundle retained at {backup}.")


def main():
    try:
        applications = Path(os.environ.get("SUBSTRATE_APPLICATIONS_DIR") or "/Applications").resolve(strict=True)
        with ExitStack() as locks:
            for root in sorted({REPO, applications}):
                fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
                locks.callback(os.close, fd)
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            update(applications)
    except (UpdateError, OSError, ValueError, KeyError, subprocess.SubprocessError, KeyboardInterrupt) as error:
        print(f"sync-kernel: {error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
PY

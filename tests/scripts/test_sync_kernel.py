# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Exercise the updater with disposable bundles and stubbed macOS/build commands."""

from __future__ import annotations

import hashlib
import itertools
import json
import os
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

from sync_kernel import installed_app
from sync_kernel.update import main

SCRIPT = Path(__file__).resolve().parents[2] / "scripts/release/sync-kernel.sh"
APP = "Substrate Next"
IDENTITY = {
    "productName": APP,
    "appId": "com.example.substrate.next",
    "executableName": "Substrate",
    "scheme": "substrate-next",
}
SIGNER = "Green Rose Systems, LLC (ZVL8XB9XGU)"
WHEEL = "substrate_kernel-2.0.0-py3-none-any.whl"
SITE = "lib/python3.14/site-packages"
DIST = f"{SITE}/substrate_kernel-2.0.0.dist-info"
RICH = f"{SITE}/rich-2.0.dist-info/METADATA"
RUNTIME = "Contents/Resources/python"
PACKAGES = ("src/substrate", "src/substrate_language_models", "example_topologies")


def _venv_python(ui: Path) -> Path:
    python = ui / ".venv/bin/python"
    python.parent.mkdir(parents=True, exist_ok=True)
    return python


def write(path, contents):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(contents)


def git(root, *arguments):
    return subprocess.check_output(
        ["git", "-C", root, *arguments], text=True, stderr=subprocess.STDOUT, timeout=10
    ).strip()


def commit(root):
    git(root, "init", "-q")
    git(root, "add", ".")
    identity = ("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid")
    git(root, *identity, "-c", "commit.gpgsign=false", "commit", "-qm", "fixture")
    return git(root, "rev-parse", "HEAD")


def digest(package):
    sha256 = hashlib.sha256()
    for item in sorted(p for p in package.rglob("*") if p.is_file()):
        for part in (item.relative_to(package).as_posix().encode(), item.read_bytes()):
            sha256.update(len(part).to_bytes(8, "big") + part)
    return sha256.hexdigest()


class DisposableInstall:
    def __init__(
        self, temporary: Path, patch: pytest.MonkeyPatch, capture: pytest.CaptureFixture[str]
    ) -> None:
        self.ui = temporary / "substrate-ui"
        self.kernel = temporary / "substrate"
        self.home = temporary / "Disposable Home"
        self.app = temporary / "Disposable Applications" / f"{APP}.app"
        self.info = self.app / "Contents/Info.plist"
        self.store = self.home / ".substrate-next/records/original"
        self.events = []
        self.capture = capture
        self.problem = ""
        self.running = True

        self.log = self.home / f"Library/Logs/{APP}/substrate.log"
        self.head = self._write_ui()
        self.kernel_head = self._write_kernel()
        self.content = {Path(path).name: digest(self.kernel / path) for path in PACKAGES}
        self._write_installed_app()
        self._set_environment(patch)
        self._replace_the_outside(patch)

    def _write_ui(self) -> str:
        write(self.ui / "scripts/release/sync-kernel.sh", SCRIPT.read_text())
        shutil.copytree(
            SCRIPT.parent / "sync_kernel",
            self.ui / "scripts/release/sync_kernel",
            ignore=shutil.ignore_patterns("__pycache__"),
        )
        write(self.ui / "src/main/identity.json", json.dumps({"next": IDENTITY}))
        pin = '[tool.uv.sources]\nsubstrate-kernel = {path = "../substrate"}'
        write(self.ui / "pyproject.toml", pin)
        write(self.ui / "package.json", '{"version": "14.0.0"}')
        write(self.ui / "package-lock.json", "{}")
        write(self.ui / "server.py", "# shipping entry\n")
        write(self.ui / "build/entitlements.mac.plist", "signed entitlements")
        write(self.ui / "src/renderer/.gitignore", "/ignored.ts\n")
        write(self.ui / ".gitignore", "/.venv/\n/build/python/\n__pycache__/\n")
        head = commit(self.ui)
        write(self.ui / "runs/notes.md", "nonshipping evidence")
        write(self.ui / "src/renderer/__pycache__/ignored.pyc", "generated cache")
        return head

    def _write_kernel(self) -> str:
        wheel = f"[tool.hatch.build.targets.wheel]\npackages = {json.dumps(PACKAGES)}\n"
        write(self.kernel / "pyproject.toml", f'[project]\nversion = "2.0.0"\n{wheel}')
        for path in PACKAGES:
            write(self.kernel / path / "__init__.py", "# current kernel")
        token_count = self.kernel / "src/substrate_language_models/token_count.py"
        write(token_count, "def count_tokens(_):\n    return 2\n")
        return commit(self.kernel)

    def _write_installed_app(self) -> None:
        refresh = {
            "distribution": "substrate-kernel",
            "version": "2.0.0",
            "selected_source": str(self.kernel),
            "editable": False,
            "packages_sha256": self.content,
        }
        write(self.ui / ".venv/substrate-kernel-refresh.json", json.dumps(refresh))
        write(self.store, "untouched state")
        write(self.app / "Contents/Resources/old-only", "original bytes")
        info = {
            "CFBundleIdentifier": IDENTITY["appId"],
            "CFBundleName": APP,
            "CFBundleExecutable": "Substrate",
            "CFBundleShortVersionString": "14.0.0",
            "CFBundleVersion": "20",
            "CFBundleURLTypes": [{"CFBundleURLSchemes": [IDENTITY["scheme"]]}],
            "SubstrateUICommit": self.head,
            "SubstrateKernelCommit": "prior",
        }
        self.info.write_bytes(plistlib.dumps(info))
        write(self.log, self.ready_log())

    def _set_environment(self, patch: pytest.MonkeyPatch) -> None:
        environment = {
            "HOME": str(self.home),
            "SUBSTRATE_APP": APP,
            "SUBSTRATE_APPLICATIONS_DIR": str(self.app.parent),
            "SUBSTRATE_INSTALL": "caller choice",
            "SUBSTRATE_UI_COMMIT": "caller commit",
            "SUBSTRATE_HOME": str(self.store.parents[1]),
            "SUBSTRATE_DAEMON_SOCK": "existing user daemon",
            "SMOKE_UNSIGNED": "1",
            "SMOKE_TARGET": "source",
            "SHELL": "/bin/bash",
            "PATH": os.environ["PATH"] + ":/fixture path with ' and $(printf changed)",
        }
        for key, value in environment.items():
            patch.setenv(key, value)

    def _replace_the_outside(self, patch: pytest.MonkeyPatch) -> None:
        ticks = itertools.count()
        clock = SimpleNamespace(monotonic=lambda: next(ticks), sleep=lambda _: None)
        patch.setattr(installed_app, "time", clock)
        patch.setattr(installed_app, "is_healthy", lambda port: port == "43123")
        self.run = self.output_of = self.boundary

        rename = Path.rename

        def tracked_rename(path: Path, target: Path) -> Path:
            incoming = ".incoming-" in path.name
            self.events.append("rename:incoming" if incoming else "rename:original")
            if self.problem == "promote" and incoming:
                raise OSError("fixture promotion failed")
            return rename(path, target)

        patch.setattr(Path, "rename", tracked_rename)

    def ready_log(self):
        spawn = self.app / RUNTIME / "bin/python3"
        return f"=== fixture app boot ===\n[electron] spawning server: {spawn} server.py\n[electron] server up on http://127.0.0.1:43123\n"

    def call(self, problem=""):
        self.problem = problem
        try:
            main(self.ui, [], self)
        except SystemExit as failure:
            return failure.code, self.capture.readouterr().err
        return 0, self.capture.readouterr().out

    def record(self, action):
        self.events.append(action)
        if self.problem == action:
            raise OSError(f"fixture {action} failure")

    def pack_runtime(self):
        runtime = self.ui / "build/python"
        for path in PACKAGES:
            shutil.copytree(self.kernel / path, runtime / SITE / Path(path).name)
        if self.problem in self.content:
            write(runtime / SITE / self.problem / "__init__.py", "# unexpected file")
        source = {"commit": self.kernel_head, "version": "2.0.0", "releasable": True}
        write(runtime / "KERNEL_SOURCE", json.dumps(source))
        write(runtime / DIST / "METADATA", "Name: substrate-kernel\nVersion: 2.0.0\n")
        write(runtime / DIST / "WHEEL", "Wheel-Version: 1.0\n")
        write(runtime / DIST / "RECORD", "substrate/__init__.py,,\n")
        wheel = {
            "url": f"file:///tmp/kernel fixture/{WHEEL}",
            "archive_info": {"hashes": {"sha256": "a" * 64}},
        }
        write(runtime / DIST / "direct_url.json", json.dumps(wheel))
        write(runtime / RICH, "Name: rich\nVersion: 2.0\n")

    def builder(self, arguments, environment):
        self.record("builder")
        expected = "--no-install electron-builder --mac --dir --config electron-builder.config.js"
        assert arguments[:6] == tuple(expected.split())
        assert "-c.mac.notarize=false" in arguments and "-c.forceCodeSigning=true" in arguments
        assert arguments[-2:] == ("--publish", "never")
        assert (
            environment["SUBSTRATE_INSTALL"] == "next"
            and environment["SUBSTRATE_UI_COMMIT"] == self.head
        )
        out = Path(
            next(a.split("=", 1)[1] for a in arguments if a.startswith("-c.directories.output="))
        )
        app = out / "arm64" / "Different filename.app"
        runtime = app / RUNTIME
        shutil.copytree(self.ui / "build/python", runtime)
        source = json.loads((runtime / "KERNEL_SOURCE").read_bytes())
        assert source["releasable"] is False
        assert source["wheel_sha256"] in (runtime / "VERIFICATION_BUILD").read_text()
        info = plistlib.loads(self.info.read_bytes())
        info.update(
            CFBundleVersion="21",
            SubstrateKernelCommit=source["commit"],
            SubstrateKernelVersion=source["version"],
            SubstrateKernelReleasable="false",
        )
        alterations = {
            "candidate-ui": ("SubstrateUICommit", self.head + "+dirty"),
            "older-build": ("CFBundleVersion", "9"),
            "candidate-provenance": ("SubstrateKernelCommit", "incorrect"),
            "candidate-id": ("CFBundleIdentifier", "wrong.candidate"),
        }
        if self.problem in alterations:
            key, value = alterations[self.problem]
            info[key] = value
        if self.problem == "candidate-wheel":
            url = runtime / DIST / "direct_url.json"
            write(url, url.read_text().replace("a" * 64, "b" * 64))
        (app / "Contents/Info.plist").write_bytes(plistlib.dumps(info))
        decoy = out / "arm64/Decoy.app/Contents/Info.plist"
        decoy.parent.mkdir(parents=True)
        if self.problem != "ambiguous":
            info["CFBundleIdentifier"] = "decoy.identity"
        decoy.write_bytes(plistlib.dumps(info))

    def codesign(self, arguments):
        bundle = arguments[-1]
        fresh = (bundle / RUNTIME / "VERIFICATION_BUILD").is_file()
        where = (
            "installed"
            if bundle == self.app
            else "staged"
            if bundle.parent == self.app.parent
            else "candidate"
        )
        if arguments[0] == "--verify":
            assert arguments[1:4] == ("--deep", "--strict", "-R")
            required = '=anchor apple generic and certificate leaf[subject.OU] = "ZVL8XB9XGU"'
            assert arguments[4] == required
            self.record(f"verify:{where}:{'new' if fresh else 'old'}")
            return ""
        assert arguments[:2] == ("--display", "--verbose=4")
        team = "ZVL8XB9XGU"
        if self.problem == ("candidate-signing" if fresh else "original-signing"):
            team = "WRONG_TEAM"
        return "\n".join(
            (
                f"Identifier={IDENTITY['appId']}",
                f"Authority=Developer ID Application: {SIGNER}",
                f"TeamIdentifier={team}",
                "CodeDirectory xyz flags=0x10000(runtime)",
                "CDHash=" + ("a" if fresh else "b") * 40,
            )
        )

    def runtime(self, arguments, environment):
        self.record("imports")
        code, site = arguments[-2:]
        assert arguments[:4] == ("-B", "-s", "-P", "-c")
        assert Path(environment["PYTHONHOME"]) == site.parents[2]
        assert Path(environment["HOME"]) != self.home
        bootstrap = """
import sys
from pathlib import Path
code, site = sys.argv[1:]
sys.prefix = str(Path(site).parents[2])
sys.path.insert(0, site)
sys.argv = ["-c", site]
exec(code)
"""
        if self.problem == "missing-dependency":
            shutil.rmtree(site / "rich-2.0.dist-info")
        if self.problem == "dependency-metadata":
            with (site / "rich-2.0.dist-info/METADATA").open("a") as f:
                f.write("Requires-Dist: missing-package\n")
        return subprocess.check_output(
            [sys.executable, "-I", "-S", "-B", "-c", bootstrap, code, site], text=True, timeout=10
        )

    def boundary(self, command, *arguments, environment=None, timeout=None):
        stdout = ""
        if command == "git":
            stdout = git(self.ui, *map(str, arguments))
        elif command == "node":
            assert (
                environment["SUBSTRATE_INSTALL"] == "next"
                and environment["SUBSTRATE_UI_COMMIT"] == self.head
            )
            stdout = SIGNER
        elif command == "bash":
            assert arguments == ("scripts/release/install-local-substrate.sh",)
            self.record("refresh")
        elif command == "npm":
            assert arguments[0] == "run"
            self.record(arguments[1])
            if arguments[1] == "pack:runtime":
                self.pack_runtime()
            if arguments[1] == "smoke:packaged":
                assert environment["SMOKE_TARGET"] == "packaged"
                assert "SMOKE_UNSIGNED" not in environment
                assert "SUBSTRATE_DAEMON_SOCK" not in environment
                assert Path(environment["HOME"]) != self.home
                assert environment["SMOKE_STATE"] == environment["SUBSTRATE_HOME"]
                launchd = dict(environment, PATH="/usr/bin:/bin:/usr/sbin:/sbin")
                command_line = [environment["SHELL"], "-ilc", 'printf "%s" "$PATH"']
                restored = subprocess.check_output(command_line, env=launchd, timeout=5).decode()
                assert restored == os.environ["PATH"]
                candidate = Path(environment["SHAKEOUT_APP"])
                assert (candidate / RUNTIME / "VERIFICATION_BUILD").is_file()
        elif command == "npx":
            self.builder(arguments, environment)
        elif command == "uv":
            assert arguments[:4] == ("export", "--frozen", "--no-dev", "--no-emit-project")
            stdout = "rich==2.0\nunused==1 ; sys_platform == 'never'"
        elif isinstance(command, Path) and command.name == "python3":
            stdout = self.runtime(arguments, environment)
        elif command == "codesign":
            stdout = self.codesign(arguments)
        elif command == "ditto":
            self.events.append("copy")
            if self.problem == "copy":
                arguments[-1].mkdir()
                raise OSError("fixture copy failure")
            shutil.copytree(*arguments)
            if self.problem == "staged-provenance":
                write(arguments[-1] / RUNTIME / "VERIFICATION_BUILD", "tampered marker")
        elif command == "ps":
            assert arguments == ("-axww", "-o", "command=")
            stdout = str(self.app.parent / "Different.app/Contents/MacOS/Substrate")
            if self.running:
                stdout += f"\n{self.app}/Contents/MacOS/Substrate"
        elif command == "osascript":
            assert arguments == ("-l", "JavaScript", "-e", installed_app.QUIT_APP, self.app)
            tag = "new" if (self.app / RUNTIME).exists() else "old"
            self.record(f"quit:{tag}")
            self.running = self.problem == "stuck"
        elif command == "open":
            assert arguments == ("-g", self.app)
            fresh = (self.app / RUNTIME).exists()
            self.record("open:new" if fresh else "open:old")
            self.running = True
            if not (fresh and self.problem == "unready"):
                with self.log.open("a") as log:
                    log.write(self.ready_log())
        else:
            pytest.fail(f"Unexpected command {command!r}: {arguments!r}")
        return subprocess.CompletedProcess((command, *arguments), 0, stdout, "")

    def backups(self):
        return list(self.app.parent.glob(".*.backup-*.app"))

    def original(self, before):
        assert (self.app.stat().st_ino, self.info.read_bytes()) == before
        assert (self.app / "Contents/Resources/old-only").read_text() == "original bytes"
        assert self.store.read_text() == "untouched state"
        assert not self.backups() and not list(self.app.parent.glob(".*.incoming-*.app"))


@pytest.fixture
def install(tmp_path, monkeypatch, capsys):
    return DisposableInstall(tmp_path.resolve(), monkeypatch, capsys)


def test_shell_entry_takes_no_argument(install):
    _venv_python(install.ui).symlink_to(sys.executable)
    result = subprocess.run(
        ["/bin/bash", install.ui / "scripts/release/sync-kernel.sh", "--now"],
        text=True,
        capture_output=True,
        timeout=10,
    )
    assert result.returncode == 1
    assert result.stderr == "sync-kernel: usage: scripts/release/sync-kernel.sh\n"


def test_what_the_shell_entry_starts_finds_its_input_at_its_end(install):
    python = _venv_python(install.ui)
    write(python, "#!/bin/sh\ncat\n")
    python.chmod(0o755)
    result = subprocess.run(
        ["/bin/bash", install.ui / "scripts/release/sync-kernel.sh"],
        input="typed at the terminal\n",
        text=True,
        capture_output=True,
        timeout=10,
    )
    assert (result.returncode, result.stdout) == (0, "")


def test_shell_entry_rejects_unknown_install_with_disposable_root(install):
    _venv_python(install.ui).symlink_to(sys.executable)
    result = subprocess.run(
        ["/bin/bash", install.ui / "scripts/release/sync-kernel.sh"],
        env=dict(os.environ, SUBSTRATE_APP="Unknown"),
        text=True,
        capture_output=True,
        timeout=10,
    )
    assert result.returncode == 1 and "no unique install record" in result.stderr


def test_matching_install_promotes_verified_bundle_and_retains_original(install):
    before = install.app.stat().st_ino, install.info.read_bytes()
    code, output = install.call()
    assert code == 0, output
    (backup,) = install.backups()
    assert (backup.stat().st_ino, (backup / "Contents/Info.plist").read_bytes()) == before
    assert (backup / "Contents/Resources/old-only").read_text() == "original bytes"
    assert install.store.read_text() == "untouched state"
    info = plistlib.loads(install.info.read_bytes())
    source = json.loads((install.app / RUNTIME / "KERNEL_SOURCE").read_bytes())
    assert info["SubstrateUICommit"] == install.head
    assert info["CFBundleShortVersionString"] == "14.0.0"
    assert info["CFBundleVersion"] == "21" and info["SubstrateKernelCommit"] == install.kernel_head
    assert info["SubstrateKernelVersion"] == "2.0.0"
    assert info["SubstrateKernelReleasable"] == "false"
    assert source["releasable"] is False and source["packages_sha256"] == install.content
    assert source["wheel"] == WHEEL and source["wheel_sha256"] == "a" * 64
    steps = "verify:installed:old refresh build pack:runtime builder verify:candidate:new imports smoke:packaged copy verify:staged:new verify:installed:old quit:old rename:original rename:incoming verify:installed:new open:new"
    assert install.events == steps.split()


@pytest.mark.parametrize(
    "key", ["SubstrateUICommit", "CFBundleIdentifier", "CFBundleShortVersionString"]
)
def test_refuses_different_installed_ui_before_build(install, key):
    info = plistlib.loads(install.info.read_bytes())
    info[key] = "different"
    install.info.write_bytes(plistlib.dumps(info))
    before = install.app.stat().st_ino, install.info.read_bytes()
    code, error = install.call()
    assert code == 1 and "mismatch" in error and not install.events
    install.original(before)


@pytest.mark.parametrize(
    "path",
    (
        "server.py build/entitlements.mac.plist package-lock.json root_application.py "
        "topologies/new.py backend/applications/new.py backend/new.py command_line/new.py src/new.ts "
        "src/renderer/ignored.ts harness/new.ts scripts/new.sh uv.lock .python-version"
    ).split(),
)
def test_refuses_dirty_shipping_inputs(install, path):
    write(install.ui / path, "changed shipping input")
    code, error = install.call()
    assert code == 1 and "shipping inputs differ from HEAD" in error and path in error
    assert not install.events


@pytest.mark.parametrize(
    ("failure", "reason"),
    [
        ("original-signing", "unexpected Developer ID"),
        ("refresh", "fixture refresh failure"),
        ("build", "fixture build failure"),
        ("pack:runtime", "fixture pack:runtime failure"),
        ("substrate", "differ from the refreshed local source"),
        ("example_topologies", "differ from the refreshed local source"),
        ("builder", "fixture builder failure"),
        ("ambiguous", "exactly one candidate"),
        ("candidate-id", "exactly one candidate"),
        ("candidate-ui", "SubstrateUICommit mismatch"),
        ("older-build", "build version is older"),
        ("candidate-provenance", "provenance disagrees"),
        ("verify:candidate:new", "fixture verify:"),
        ("candidate-signing", "unexpected Developer ID"),
        ("candidate-wheel", "wrong wheel"),
        ("missing-dependency", "closure differs"),
        ("dependency-metadata", "unsatisfied bundled requirement"),
        ("imports", "fixture imports failure"),
        ("smoke:packaged", "fixture smoke:packaged failure"),
        ("copy", "fixture copy failure"),
        ("staged-provenance", "provenance disagrees"),
    ],
)
def test_failed_candidate_checks_leave_original_running_and_untouched(install, failure, reason):
    before = install.app.stat().st_ino, install.info.read_bytes()
    code, error = install.call(failure)
    assert code == 1 and reason in error
    assert install.running and not any(
        e.startswith(("quit", "rename", "open")) for e in install.events
    )
    install.original(before)


def test_quit_deadline_preserves_running_original(install):
    before = install.app.stat().st_ino, install.info.read_bytes()
    code, error = install.call("stuck")
    assert code == 1 and "app process remains after 60s" in error
    assert install.events[-1] == "quit:old" and install.running
    install.original(before)


@pytest.mark.parametrize("failure", ["promote", "verify:installed:new", "open:new", "unready"])
def test_failed_promotion_verification_or_launch_restores_and_reopens_original(install, failure):
    before = install.app.stat().st_ino, install.info.read_bytes()
    code, error = install.call(failure)
    assert code == 1 and "original kept" in error and "reopen requested" in error
    assert "quit:old" in install.events and install.events[-1] == "open:old"
    if failure == "unready":
        assert "quit:new" in install.events
    install.original(before)

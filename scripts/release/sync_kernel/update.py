# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An update: the app of this commit, built with the substrate beside it, proved and installed."""

from __future__ import annotations

import fcntl
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
from collections.abc import Mapping
from contextlib import ExitStack
from pathlib import Path

from .app_bundle import (
    AppIdentity,
    Signer,
    build_version,
    find_candidate,
    packaging_signer,
    properties_of,
    signed_code_hash,
)
from .commands import Commands
from .exceptions import UpdateError
from .installed_app import Replacement, processes_of, stop_app
from .kernel_runtime import KernelSource, bundled_digests, installed_wheel, stamp_runtime
from .shipping_inputs import require_clean
from .utils import head_of, read_json, require

DEFAULT_APP = "Substrate"
DEFAULT_APPLICATIONS = "/Applications"
LOGIN_PATH = '"$SUBSTRATE_SMOKE_LOGIN_PATH_VALUE"'
LOGIN_PROFILES = {
    "bash": (".bash_profile", f"export PATH={LOGIN_PATH}"),
    "zsh": (".zlogin", f"export PATH={LOGIN_PATH}"),
    "fish": (".config/fish/config.fish", f"set -gx PATH (string split -- : {LOGIN_PATH})"),
    "csh": (".login", f"setenv PATH {LOGIN_PATH}"),
    "tcsh": (".login", f"setenv PATH {LOGIN_PATH}"),
}
OTHER_PROFILE = (".profile", f"export PATH={LOGIN_PATH}")
DROPPED_PREFIXES = ("PYTHON", "XDG_", "SUBSTRATE_DAEMON_", "SUBSTRATE_TRACE_")
DROPPED_NAMES = {
    "SMOKE_UNSIGNED",
    "ELECTRON_RUN_AS_NODE",
    "SUBSTRATE_BOOT_ID",
    "BASH_ENV",
    "ENV",
    "ZDOTDIR",
}


class Update:
    def __init__(self, commands: Commands, checkout: Path, applications: Path) -> None:
        self._commands = commands
        self._checkout = checkout
        self._kernel = (checkout / "../substrate").resolve()
        self._identity = selected_identity(checkout)
        self._installed = applications / f"{self._identity.product_name}.app"
        self._head = head_of(commands, checkout)
        require_clean(commands, checkout, self._head)
        self._ui_version: str = read_json(checkout / "package.json")["version"]
        self._properties = properties_of(self._installed)
        self._build = self._build_version(self._properties)
        self._environment = {
            **os.environ,
            "SUBSTRATE_INSTALL": self._identity.install,
            "SUBSTRATE_UI_COMMIT": self._head,
        }
        self._signer: Signer = packaging_signer(commands, self._environment)
        self._code_hash = self._signed_code_hash(self._installed)
        self._folder = self._installed.stat()
        self._kernel_head = head_of(commands, self._kernel)

    def run(self) -> None:
        with (
            tempfile.TemporaryDirectory(prefix="substrate-sync-") as work,
            tempfile.TemporaryDirectory(prefix="substrate-smoke-", dir="/tmp") as smoke,
        ):
            name = self._identity.product_name
            print(f"sync-kernel: rebuilding {name} for UI {self._head}", flush=True)
            source = self._build_runtime()
            candidate = self._build_candidate(Path(work).resolve() / "builder")
            code_hash = self._verify(candidate, source)
            self._smoke_test(candidate, source, Path(smoke).resolve())
            backup = self._install(candidate, source, code_hash)
            print(f"sync-kernel: {self._installed} is ready. Prior bundle retained at {backup}.")

    def _build_runtime(self) -> KernelSource:
        self._commands.run("bash", "scripts/release/install-local-substrate.sh")
        self._commands.run("npm", "run", "build")
        self._commands.run("npm", "run", "pack:runtime")
        runtime = self._checkout / "build/python"
        return stamp_runtime(
            self._commands, self._checkout, self._kernel, runtime, self._kernel_head
        )

    def _build_candidate(self, output: Path) -> Path:
        require_clean(self._commands, self._checkout, self._head)
        self._commands.run(
            "npx",
            "--no-install",
            "electron-builder",
            "--mac",
            "--dir",
            "--config",
            "electron-builder.config.js",
            "-c.mac.notarize=false",
            "-c.forceCodeSigning=true",
            f"-c.directories.output={output}",
            "--publish",
            "never",
            environment=self._environment,
        )
        return find_candidate(output, self._identity.app_id)

    def _verify(self, bundle: Path, source: KernelSource) -> str:
        code_hash = self._signed_code_hash(bundle)
        properties = properties_of(bundle)
        require(
            self._build_version(properties) >= self._build,
            "candidate build version is older than the installed build",
        )
        runtime = bundle / "Contents/Resources/python"
        require(
            source.is_stamped_on(runtime)
            and properties.get("SubstrateKernelCommit") == source.commit
            and properties.get("SubstrateKernelVersion") == source.version
            and properties.get("SubstrateKernelReleasable") == "false",
            f"verification build provenance disagrees with the signed bundle: {bundle}",
        )
        require(
            installed_wheel(runtime, source.version) == (source.wheel, source.wheel_sha256)
            and bundled_digests(runtime, source.packages_sha256) == source.packages_sha256,
            f"wrong wheel or kernel content inside the signed bundle: {bundle}",
        )
        return code_hash

    def _smoke_test(self, candidate: Path, source: KernelSource, folder: Path) -> None:
        from .runtime_audit import audit_runtime  # noqa: PLC0415 — the install brings `packaging`

        environment = smoke_environment(folder, candidate, self._environment)
        audit_runtime(self._commands, candidate, environment, source.version)
        self._commands.run("npm", "run", "smoke:packaged", environment=environment, timeout=420)
        require(
            not processes_of(self._commands, candidate),
            f"candidate smoke left a process running: {candidate}",
        )

    def _install(self, candidate: Path, source: KernelSource, code_hash: str) -> Path:
        hold = uuid.uuid4().hex
        beside = f".{self._identity.product_name}"
        incoming = self._installed.with_name(f"{beside}.incoming-{hold}.app")
        backup = self._installed.with_name(f"{beside}.backup-{hold}.app")
        require(
            not os.path.lexists(incoming) and not os.path.lexists(backup),
            "staging or backup path already exists",
        )
        try:
            self._commands.run("ditto", candidate, incoming)
            require(
                self._verify(incoming, source) == code_hash,
                "staged candidate signature differs from verified candidate",
            )
            self._stop_installed()
            replacement = Replacement(
                self._commands, self._identity, self._installed, incoming, backup
            )
            replacement.swap(lambda bundle: self._verify(bundle, source), code_hash)
        finally:
            if incoming.is_dir():
                shutil.rmtree(incoming)
        return backup

    def _stop_installed(self) -> None:
        require_clean(self._commands, self._checkout, self._head)
        require(
            os.path.samestat(self._installed.stat(), self._folder)
            and properties_of(self._installed) == self._properties
            and self._signed_code_hash(self._installed) == self._code_hash,
            "installed bundle changed during the update",
        )
        print(f"sync-kernel: candidate verified, stopping {self._installed}", flush=True)
        stop_app(self._commands, self._installed)
        require(
            os.path.samestat(self._installed.stat(), self._folder),
            "installed bundle changed while it was stopping",
        )

    def _build_version(self, properties: Mapping[str, object]) -> tuple[int, ...]:
        return build_version(properties, self._identity, self._ui_version, self._head)

    def _signed_code_hash(self, bundle: Path) -> str:
        return signed_code_hash(self._commands, bundle, self._identity, self._signer)


def selected_identity(checkout: Path) -> AppIdentity:
    identities = read_json(checkout / "src/main/identity.json")
    name = os.environ.get("SUBSTRATE_APP") or DEFAULT_APP
    matches = [
        AppIdentity.from_record(install, record)
        for install, record in identities.items()
        if record["productName"] == name
    ]
    require(len(matches) == 1, f"no unique install record for SUBSTRATE_APP={name!r}")
    return matches[0]


def smoke_environment(
    folder: Path, candidate: Path, environment: Mapping[str, str]
) -> dict[str, str]:
    home = folder / "smoke-home"
    state = home / "state"
    state.mkdir(parents=True)
    shell = Path(environment.get("SHELL") or "/bin/zsh").name
    profile, restore = LOGIN_PROFILES.get(shell, OTHER_PROFILE)
    startup = home / profile
    startup.parent.mkdir(parents=True, exist_ok=True)
    startup.write_text(restore + "\n")
    kept = {
        name: value
        for name, value in environment.items()
        if not name.startswith(DROPPED_PREFIXES) and name not in DROPPED_NAMES
    }
    return {
        **kept,
        "HOME": str(home),
        "ZDOTDIR": str(home),
        "SUBSTRATE_HOME": str(state),
        "SMOKE_STATE": str(state),
        "SMOKE_TARGET": "packaged",
        "SHAKEOUT_APP": str(candidate),
        "SUBSTRATE_SMOKE_LOGIN_PATH_VALUE": environment.get("PATH", os.defpath),
    }


def main(checkout: Path, words: list[str], commands: Commands) -> None:
    folder = os.environ.get("SUBSTRATE_APPLICATIONS_DIR") or DEFAULT_APPLICATIONS
    try:
        applications = Path(folder).resolve(strict=True)
        with ExitStack() as locks:
            for root in sorted({checkout, applications}):
                descriptor = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
                locks.callback(os.close, descriptor)
                fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
            require(not words, "usage: scripts/release/sync-kernel.sh")
            Update(commands, checkout, applications).run()
    except (
        UpdateError,
        OSError,
        ValueError,
        KeyError,
        subprocess.SubprocessError,
        KeyboardInterrupt,
    ) as error:
        print(f"sync-kernel: {error}", file=sys.stderr)
        sys.exit(1)

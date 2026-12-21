# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Exercise the UI against its non-editable local Substrate installation."""

from __future__ import annotations

import asyncio
import base64
import csv
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import sysconfig
import tomllib
import venv
from collections.abc import AsyncIterator
from importlib.metadata import distribution
from pathlib import Path
from urllib.parse import unquote, urlsplit

UI = Path(__file__).resolve().parents[1]
DISTRIBUTION = "substrate-kernel"
REFRESH = UI / "scripts" / "release" / "install-local-substrate.sh"


def _package_contents(root: Path) -> dict[str, bytes]:
    return {
        path.relative_to(root).as_posix(): path.read_bytes()
        for path in root.rglob("*")
        if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc"
    }


def _wheel_packages(checkout: Path) -> list[str]:
    project = tomllib.loads((checkout / "pyproject.toml").read_text())
    return project["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"]


def _verify_install(site: Path, checkout: Path) -> Path:
    installed = distribution(DISTRIBUTION)
    metadata = next(
        path for path in installed.files or () if path.as_posix().endswith(".dist-info/METADATA")
    )
    assert Path(installed.locate_file(metadata)).resolve().is_relative_to(site)
    assert installed.metadata["Name"] == DISTRIBUTION
    assert installed.read_text("WHEEL")
    provenance = json.loads(installed.read_text("direct_url.json") or "{}")
    url = urlsplit(provenance["url"])
    assert url.scheme == "file" and Path(unquote(url.path)).resolve() == checkout
    assert not provenance["dir_info"].get("editable", False)
    library = tomllib.loads((checkout / "pyproject.toml").read_text())
    assert installed.version == library["project"]["version"]

    spec = importlib.util.find_spec("substrate")
    assert spec and spec.origin
    origin = Path(spec.origin).resolve()
    assert origin == (site / "substrate" / "__init__.py")
    assert origin == Path(installed.locate_file("substrate/__init__.py")).resolve()
    for path in _wheel_packages(checkout):
        current = _package_contents(checkout / path)
        assert current and _package_contents(site / Path(path).name) == current, (
            f"The installed {Path(path).name} differs from the UI pin. "
            "Refresh it with scripts/release/install-local-substrate.sh."
        )
    return origin


async def _run_topologies(root: Path, installed_origin: Path) -> None:
    from msgspec import Struct

    import substrate
    from substrate import Initial, Producer, Runtime, Topology, read_record
    from substrate_language_models.deterministic_responder import DeterministicResponder
    from topologies.session.events import UserMessage
    from topologies.session.language_analysis import view
    from topologies.session.configuration import SessionConfig
    from topologies.session.topology import SessionTopology

    assert Path(substrate.__file__).resolve() == installed_origin

    class BoundaryMessage(Struct, frozen=True):
        text: str

    async def emit_message(_: dict) -> AsyncIterator[BoundaryMessage]:
        yield BoundaryMessage("Installed runtime")

    producer = Producer(emit_message, (BoundaryMessage,), deterministic=True)
    basic = Topology(producers=(producer,), initial=(Initial(producer, {}),))
    basic_root = root / "basic"
    assert (await Runtime(basic_root, persistent=True).run(basic)).status == "finalised"
    assert [e["payload"] for e in read_record(basic_root) if e["kind"] == "BoundaryMessage"] == [
        {"text": "Installed runtime"}
    ]

    assert Path(view.__file__).resolve().is_relative_to(UI / "topologies" / "session")
    assert importlib.util.find_spec("substrate.language") is None
    user_text = "Where is the setting?"
    model_text = "The setting is in the configuration file."
    message = UserMessage(
        text=user_text, turn_index=0, assembled_prompt=user_text, slash_source="chat"
    )
    session = SessionTopology(
        config=SessionConfig(
            driver=DeterministicResponder(menu=[model_text]),
            driver_name="deterministic",
            driver_context_tokens=4096,
            seed="",
            tools={},
            session_id="s_installed_boundary",
            workspace_path=str(root),
            language=True,
        )
    )
    session_root = root / "session"
    result = await Runtime(session_root, persistent=True).resume(session, resume_event=message)
    assert result.status == "paused"
    events = list(read_record(session_root))
    (reply,) = [event for event in events if event["kind"] == "ModelReply"]
    (returned,) = [event for event in events if event["kind"] == "Returned"]
    assert reply["payload"]["text"] == model_text
    assert returned["payload"] == {"turn_index": 0, "reason": "replied", "detail": ""}

    profiles = [event for event in events if event["kind"] == "LanguageProfile"]
    assert [(e["payload"]["stream"], e["payload"]["pairing"]) for e in profiles] == [
        ("user", None),
        ("model", None),
        ("relation", "final"),
        ("relation", "turn"),
    ]
    assert all(reply["seq"] < event["seq"] < returned["seq"] for event in profiles)
    language = view.language_view(session_root)
    for stream, words in (("user", 4), ("model", 7)):
        points = language["lanes"][stream]["words"]["points"]
        assert [(point["turn"], point["value"]) for point in points] == [(0, words)]


def _installed_probe(root: Path) -> None:
    assert sys.flags.isolated and sys.flags.no_site
    environment = UI / ".venv"
    assert Path(sys.prefix).resolve() == environment.resolve()
    site = Path(sysconfig.get_path("purelib")).resolve()
    assert site.is_relative_to(environment.resolve())
    pin = tomllib.loads((UI / "pyproject.toml").read_text())["tool"]["uv"]["sources"][DISTRIBUTION]
    assert not pin.get("editable", False)
    checkout = (UI / pin["path"]).resolve()
    assert not root.is_relative_to(checkout) and not root.is_relative_to(UI)

    sys.path.extend([str(site), str(UI)])
    origin = _verify_install(site, checkout)
    asyncio.run(_run_topologies(root, origin))
    assert all(entry and not Path(entry).resolve().is_relative_to(checkout) for entry in sys.path)
    packages = {Path(path).name for path in _wheel_packages(checkout)}
    for name, module in sys.modules.copy().items():
        package = name.partition(".")[0]
        if package in packages:
            assert Path(module.__file__).resolve().is_relative_to(site / package), name


def test_installed_substrate_runs_a_public_topology_and_a_headless_session(tmp_path: Path) -> None:
    result = subprocess.run(
        [UI / ".venv/bin/python", "-I", "-S", "-B", Path(__file__).resolve(), tmp_path],
        cwd=tmp_path,
        env={**os.environ, "SUBSTRATE_HOME": str(tmp_path / "home")},
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_refresh_verifier_refuses_stale_package_content(tmp_path: Path) -> None:
    ui = tmp_path / "ui"
    checkout = tmp_path / "substrate"
    source = checkout / "src/substrate"
    examples = checkout / "example_topologies"
    for package in (source, examples):
        package.mkdir(parents=True)
        (package / "__init__.py").write_text("value = 'old'\n")
    (checkout / "pyproject.toml").write_text(
        '[build-system]\nrequires = ["hatchling"]\nbuild-backend = "hatchling.build"\n'
        '[project]\nname = "substrate-kernel"\nversion = "2.0.0"\nreadme = "README.md"\n'
        '[tool.hatch.build.targets.wheel]\npackages = ["src/substrate", "example_topologies"]\n'
    )
    (checkout / "README.md").write_text("Fixture package\n")
    (checkout / "LICENSE").write_text("Fixture license\n")
    script = ui / "scripts" / "release" / REFRESH.name
    script.parent.mkdir(parents=True)
    shutil.copyfile(REFRESH, script)
    shutil.copyfile(UI / ".python-version", ui / ".python-version")
    (ui / "pyproject.toml").write_text(
        '[tool.uv.sources]\nsubstrate-kernel = {path = "../substrate", editable = false}\n'
    )
    venv_root = ui / ".venv"
    venv.create(venv_root, with_pip=False, symlinks=True)
    python = venv_root / "bin/python"
    site = Path(
        subprocess.check_output(
            [python, "-I", "-c", "import sysconfig; print(sysconfig.get_path('purelib'))"],
            text=True,
            timeout=10,
        ).strip()
    )
    shutil.copytree(source, site / "substrate")
    shutil.copytree(examples, site / "example_topologies")
    info = site / "substrate_kernel-2.0.0.dist-info"
    info.mkdir()
    (info / "METADATA").write_text(f"Name: {DISTRIBUTION}\nVersion: 2.0.0\n")
    (info / "WHEEL").write_text(
        "Wheel-Version: 1.0\nGenerator: fixture\nRoot-Is-Purelib: true\nTag: py3-none-any\n"
    )
    (info / "direct_url.json").write_text(json.dumps({"url": checkout.as_uri(), "dir_info": {}}))

    def write_record() -> None:
        with (info / "RECORD").open("w", newline="") as record:
            writer = csv.writer(record)
            for path in sorted([site / "substrate/__init__.py", *info.iterdir()]):
                if path.name == "RECORD":
                    continue
                data = path.read_bytes()
                digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=")
                writer.writerow(
                    [path.relative_to(site).as_posix(), "sha256=" + digest.decode(), len(data)]
                )
            writer.writerow([f"{info.name}/RECORD", "", ""])

    def expected_digest(files: dict[str, bytes]) -> str:
        framed = b"".join(
            len(name.encode()).to_bytes(8, "big")
            + name.encode()
            + len(data).to_bytes(8, "big")
            + data
            for name, data in sorted(files.items())
        )
        return hashlib.sha256(framed).hexdigest()

    write_record()
    uv = venv_root / "bin/uv"
    uv.write_text("#!/bin/sh\nexit 0\n")
    uv.chmod(0o755)
    environment = {**os.environ, "PATH": str(uv.parent) + os.pathsep + os.environ["PATH"]}
    fresh = subprocess.run(
        ["bash", script], env=environment, capture_output=True, text=True, timeout=10
    )
    assert fresh.returncode == 0, fresh.stderr
    stamp = venv_root / "substrate-install.json"
    compatibility_stamp = venv_root / "substrate-kernel-refresh.json"
    fresh_stamp = stamp.read_bytes()
    assert compatibility_stamp.read_bytes() == fresh_stamp
    recorded = json.loads(fresh_stamp)
    inputs = {
        name: (checkout / name).read_bytes()
        for name in (
            "pyproject.toml",
            "README.md",
            "LICENSE",
            "src/substrate/__init__.py",
            "example_topologies/__init__.py",
        )
    }
    metadata = _package_contents(info)
    core = _package_contents(source)
    topologies = _package_contents(examples)
    assert recorded["source_git_revision"] == "unavailable"
    assert recorded["source_input_files"] == sorted(inputs)
    assert recorded["source_inputs_sha256"] == expected_digest(inputs)
    assert recorded["source_content_sha256"] == expected_digest(core)
    assert recorded["installed_content_sha256"] == expected_digest(core)
    assert recorded["packages_sha256"] == {
        "substrate": expected_digest(core),
        "example_topologies": expected_digest(topologies),
    }
    assert recorded["installed_metadata_files"] == sorted(metadata)
    assert recorded["installed_metadata_sha256"] == expected_digest(metadata)
    assert recorded["installed_distribution_content_sha256"] == expected_digest(
        {
            **{f"substrate/{name}": data for name, data in core.items()},
            **{f"example_topologies/{name}": data for name, data in topologies.items()},
            **{f"{info.name}/{name}": data for name, data in metadata.items()},
        }
    )

    for args in (
        ["init"],
        [
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=fixture@example.invalid",
            "commit",
            "--allow-empty",
            "-m",
            "ancestor",
        ],
    ):
        subprocess.run(["git", "-C", str(tmp_path), *args], check=True, capture_output=True)
    exported = subprocess.run(
        ["bash", script], env=environment, capture_output=True, text=True, timeout=10
    )
    assert exported.returncode == 0, exported.stdout + exported.stderr
    assert json.loads(stamp.read_bytes())["source_git_revision"] == "unavailable"
    assert stamp.read_bytes() == compatibility_stamp.read_bytes() == fresh_stamp

    for args in (
        ["init"],
        ["add", "."],
        [
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=fixture@example.invalid",
            "commit",
            "-m",
            "fixture",
        ],
    ):
        subprocess.run(["git", "-C", str(checkout), *args], check=True, capture_output=True)
    revision = subprocess.check_output(
        ["git", "-C", str(checkout), "rev-parse", "HEAD"], text=True
    ).strip()
    (checkout / "README.md").write_text("Updated fixture package metadata\n")
    (info / "METADATA").write_text(f"Name: {DISTRIBUTION}\nVersion: 2.0.0\n\nUpdated description\n")
    write_record()
    refreshed = subprocess.run(
        ["bash", script], env=environment, capture_output=True, text=True, timeout=10
    )
    assert refreshed.returncode == 0, refreshed.stdout + refreshed.stderr
    fresh_stamp = stamp.read_bytes()
    updated = json.loads(fresh_stamp)
    assert updated["source_git_revision"] == revision
    assert updated["source_content_sha256"] == recorded["source_content_sha256"]
    assert updated["installed_content_sha256"] == recorded["installed_content_sha256"]
    inputs["README.md"] = (checkout / "README.md").read_bytes()
    assert updated["source_inputs_sha256"] == expected_digest(inputs)
    assert updated["source_inputs_sha256"] != recorded["source_inputs_sha256"]
    assert updated["installed_metadata_sha256"] == expected_digest(_package_contents(info))
    assert updated["installed_metadata_sha256"] != recorded["installed_metadata_sha256"]
    assert (
        updated["installed_distribution_content_sha256"]
        != recorded["installed_distribution_content_sha256"]
    )
    assert compatibility_stamp.read_bytes() == fresh_stamp

    for package in (source, examples):
        (package / "__init__.py").write_text("value = 'new'\n")
        stale = subprocess.run(
            ["bash", script], env=environment, capture_output=True, text=True, timeout=10
        )
        (package / "__init__.py").write_text("value = 'old'\n")
        assert stale.returncode == 1, stale.stdout + stale.stderr
        assert f"substrate-kernel content is stale in {package.name}" in stale.stderr
        assert "changed=['__init__.py']" in stale.stderr
        assert stamp.read_bytes() == fresh_stamp
        assert compatibility_stamp.read_bytes() == fresh_stamp


if __name__ == "__main__":
    _installed_probe(Path(sys.argv[1]).resolve())

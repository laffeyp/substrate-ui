# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Shared-store checks reject missing sessions, truncated records, changed content and broken
run linkage; the command preserves failures and requires an explicit two-checkout handoff."""

from __future__ import annotations

import copy
import json
import os
import subprocess
import sys
import venv
from pathlib import Path
from zipfile import ZipFile

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "harness" / "observation"))

import observe  # noqa: E402
import shared_store as store  # noqa: E402


def runs() -> store.Events:
    return [
        {"seq": 0, "kind": store.STARTED, "payload": {"run_id": "first"}},
        {"seq": 1, "kind": "UserMessage", "payload": {"text": store.FIRST_TEXT}},
        {"seq": 2, "kind": store.FINALISED, "payload": {}},
        {
            "seq": 3,
            "kind": store.STARTED,
            "payload": {"run_id": "second", "previous_run_id": "first"},
        },
        {"seq": 4, "kind": "UserMessage", "payload": {"text": store.SECOND_TEXT}},
        {"seq": 5, "kind": store.FINALISED, "payload": {}},
    ]


def test_complete_linked_runs_and_exact_read() -> None:
    events = runs()
    store.verify_runs(events[:3], events, 5)
    store.compare_events(store.Session("session", "record"), events, copy.deepcopy(events))


@pytest.mark.parametrize("change", ["first", "sequence", "link", "text", "boundary"])
def test_broken_branch_record_is_rejected(change: str) -> None:
    original = runs()
    changed = copy.deepcopy(original)
    if change == "first":
        changed[1]["payload"]["text"] = "rewritten"
    elif change == "sequence":
        changed[4]["seq"] = 8
    elif change == "link":
        changed[3]["payload"]["previous_run_id"] = "unrelated"
    elif change == "text":
        changed[4]["payload"]["text"] = "missing distinctive text"
    else:
        changed.pop()
    with pytest.raises(AssertionError):
        store.verify_runs(original[:3], changed, len(changed) - 1)


def test_main_reader_stopping_at_first_run_is_named() -> None:
    with pytest.raises(AssertionError, match="main read 3 of 6 events.*seq 5"):
        store.compare_events(store.Session("session", "record"), runs(), runs()[:3])


def test_main_reader_changing_content_is_named() -> None:
    changed = runs()
    changed[4]["payload"]["text"] = "lost text"
    with pytest.raises(AssertionError, match=r"main changed session event\[4\]/payload/text"):
        store.compare_events(store.Session("session", "record"), runs(), changed)


def test_missing_session_is_named() -> None:
    with pytest.raises(AssertionError, match="session identities or records differ"):
        store.compare_sessions({"parent": "record", "child": "child-record"}, {"parent": "record"})


@pytest.mark.parametrize("failure", ["", "main_read: main read 3 of 6 events"])
@pytest.mark.parametrize("explicit_python", [False, True])
def test_command_hands_off_in_order_and_preserves_failure(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, failure: str, *, explicit_python: bool
) -> None:
    main, branch = tmp_path.resolve() / "main", tmp_path.resolve() / "branch"
    override = ["--python", sys.executable] if explicit_python else []
    expected = (
        (sys.executable, sys.executable)
        if explicit_python
        else tuple(str(checkout / ".venv" / "bin" / "python3") for checkout in (main, branch))
    )

    def play(first: Path, second: Path, first_python: str, second_python: str) -> dict[str, str]:
        assert (first, second) == (main, branch)
        assert (first_python, second_python) == expected
        return {"failed": failure}

    monkeypatch.setattr(store, "play_shared_store", play)
    monkeypatch.setattr(observe, "play_shared_store", play)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "observe",
            "--scene",
            "shared_store",
            *override,
            "--compare",
            str(main),
            str(branch),
        ],
    )
    assert observe.main() == bool(failure)


def make_paired_checkout(root: Path, identity: str) -> Path:
    checkout = root / "substrate-ui"
    checkout.mkdir(parents=True)
    (checkout / "server.py").write_text("from substrate import identity\nprint(identity)\n")
    package = root / "substrate" / "src" / "substrate"
    package.mkdir(parents=True)
    module = f"identity = {identity!r}\n"
    (package / "__init__.py").write_text(module)
    dist = "substrate_kernel-0.0.0.dist-info"
    files = {
        "substrate/__init__.py": module,
        f"{dist}/METADATA": "Metadata-Version: 2.1\nName: substrate-kernel\nVersion: 0.0.0\n",
        f"{dist}/WHEEL": "Wheel-Version: 1.0\nRoot-Is-Purelib: true\nTag: py3-none-any\n",
    }
    wheel = root / "substrate_kernel-0.0.0-py3-none-any.whl"
    with ZipFile(wheel, "w") as archive:
        for name, contents in files.items():
            archive.writestr(name, contents)
        archive.writestr(
            f"{dist}/RECORD", "".join(f"{name},,\n" for name in [*files, f"{dist}/RECORD"])
        )
    venv.create(checkout / ".venv", symlinks=True)
    subprocess.run(
        [
            "uv",
            "pip",
            "install",
            "--offline",
            "--no-deps",
            "--python",
            observe.default_python(checkout),
            str(wheel),
        ],
        check=True,
    )
    return checkout


def test_launcher_uses_paired_wheels_and_rejects_source_injection(tmp_path: Path) -> None:
    baseline = make_paired_checkout(tmp_path / "baseline", "baseline")
    target = make_paired_checkout(tmp_path / "target", "target")
    scratch = tmp_path / "scratch"
    scratch.mkdir()
    stand_in = scratch / "bin" / "claude"
    stand_in.parent.mkdir()
    stand_in.write_text("#!/bin/sh\nexit 1\n")
    stand_in.chmod(0o755)

    def run(checkout: Path, python: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [python, "-I", "-B", str(store.LAUNCHER), str(checkout / "server.py")],
            cwd=scratch,
            env={
                "PATH": str(stand_in.parent) + os.pathsep + os.defpath,
                "PYTHONPATH": str(checkout.parent / "substrate" / "src"),
            },
            capture_output=True,
            text=True,
            timeout=10,
        )

    origins = {}
    for checkout in (baseline, target, baseline):
        launched = run(checkout, observe.default_python(checkout))
        assert launched.returncode == 0, launched.stderr
        assert launched.stdout.strip() == checkout.parent.name
        evidence = json.loads((scratch / "sources.json").read_text())
        (scratch / "sources.json").unlink()
        origin = Path(evidence["module"])
        assert origin.is_relative_to(checkout.resolve() / ".venv")
        assert origin.parts[-3:] == ("site-packages", "substrate", "__init__.py")
        assert evidence["substrate_source"] == str(
            checkout.resolve().parent / "substrate" / "src" / "substrate"
        )
        assert evidence["editable"] is False
        assert origins.setdefault(checkout, origin) == origin
    assert origins[baseline] != origins[target]

    wrong_wheel = run(target, observe.default_python(baseline))
    assert wrong_wheel.returncode == 1
    assert "does not match" in wrong_wheel.stderr
    direct_url = origins[target].parents[1] / "substrate_kernel-0.0.0.dist-info" / "direct_url.json"
    direct_url.write_text(
        json.dumps({"url": (target.parent / "substrate").as_uri(), "dir_info": {"editable": True}})
    )
    editable = run(target, observe.default_python(target))
    assert editable.returncode == 1
    assert "must be a noneditable substrate-kernel installation" in editable.stderr

    shadow = target / "substrate"
    shadow.mkdir()
    (shadow / "__init__.py").write_text("raise RuntimeError('source was executed')\n")
    source_injected = run(target, observe.default_python(target))
    assert source_injected.returncode == 1
    assert "must load from the virtual environment" in source_injected.stderr
    assert "source was executed" not in source_injected.stderr
    assert not (scratch / "sources.json").exists()


@pytest.mark.parametrize("arguments", [[], ["--compare", ".", ".", "--scene", "session_life"]])
def test_shared_store_requires_exclusive_comparison(
    monkeypatch: pytest.MonkeyPatch, arguments: list[str]
) -> None:
    monkeypatch.setattr(sys, "argv", ["observe", "--scene", "shared_store", *arguments])
    with pytest.raises(SystemExit, match="2"):
        observe.arguments()

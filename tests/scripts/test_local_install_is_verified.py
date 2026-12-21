# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks what `install-local-substrate.sh` writes of an install, on a disposable checkout: the
contents by their digests, the checkout's commit and no other repository's, and a refusal when the
installed package is older than its source."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from disposable_checkout import PACKAGES, DisposableCheckout, digest, package_contents

IDENTITY = ("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid")


def _git(root: Path, *arguments: str) -> str:
    return subprocess.run(
        ["git", "-C", str(root), *arguments], check=True, capture_output=True, text=True
    ).stdout


@pytest.fixture
def checkout(tmp_path: Path) -> DisposableCheckout:
    made = DisposableCheckout(tmp_path)
    refreshed = made.refresh()
    assert refreshed.returncode == 0, refreshed.stderr
    return made


def test_a_refresh_writes_the_digest_of_every_part(checkout: DisposableCheckout) -> None:
    stamp = json.loads(checkout.stamp())
    packages = {name: digest(files) for name, files in checkout.packages().items()}
    metadata = package_contents(checkout.metadata)
    assert stamp["source_git_revision"] == "unavailable"
    assert stamp["source_input_files"] == sorted(checkout.inputs())
    assert stamp["source_inputs_sha256"] == digest(checkout.inputs())
    assert stamp["source_content_sha256"] == packages["substrate"]
    assert stamp["installed_content_sha256"] == packages["substrate"]
    assert stamp["packages_sha256"] == packages
    assert stamp["installed_metadata_files"] == sorted(metadata)
    assert stamp["installed_metadata_sha256"] == digest(metadata)
    distribution = digest(checkout.distribution_files())
    assert stamp["installed_distribution_content_sha256"] == distribution


def test_a_repository_above_the_checkout_gives_it_no_commit(checkout: DisposableCheckout) -> None:
    stamp = checkout.stamp()
    _git(checkout.folder, "init")
    _git(checkout.folder, *IDENTITY, "commit", "--allow-empty", "-m", "ancestor")
    refreshed = checkout.refresh()
    assert refreshed.returncode == 0, refreshed.stdout + refreshed.stderr
    assert checkout.stamp() == stamp


def test_a_refresh_names_the_commit_and_the_new_metadata(checkout: DisposableCheckout) -> None:
    before = json.loads(checkout.stamp())
    _git(checkout.root, "init")
    _git(checkout.root, "add", ".")
    _git(checkout.root, *IDENTITY, "commit", "-m", "fixture")
    (checkout.root / "README.md").write_text("Updated fixture package metadata\n")
    checkout.write_metadata("\nUpdated description\n")

    refreshed = checkout.refresh()
    assert refreshed.returncode == 0, refreshed.stdout + refreshed.stderr
    after = json.loads(checkout.stamp())
    assert after["source_git_revision"] == _git(checkout.root, "rev-parse", "HEAD").strip()
    assert after["source_inputs_sha256"] == digest(checkout.inputs())
    assert after["installed_metadata_sha256"] == digest(package_contents(checkout.metadata))
    for part in ("source_content_sha256", "installed_content_sha256"):
        assert after[part] == before[part]
    for part in (
        "source_inputs_sha256",
        "installed_metadata_sha256",
        "installed_distribution_content_sha256",
    ):
        assert after[part] != before[part]


def test_refresh_verifier_refuses_stale_package_content(checkout: DisposableCheckout) -> None:
    stamp = checkout.stamp()
    for package in PACKAGES:
        module = checkout.root / package / "__init__.py"
        module.write_text("value = 'new'\n")
        stale = checkout.refresh()
        module.write_text("value = 'old'\n")
        assert stale.returncode == 1, stale.stdout + stale.stderr
        assert f"substrate-kernel content is stale in {Path(package).name}" in stale.stderr
        assert "changed=['__init__.py']" in stale.stderr
        assert checkout.stamp() == stamp

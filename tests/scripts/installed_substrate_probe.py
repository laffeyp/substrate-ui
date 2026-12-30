# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Runs a topology and a session on the installed packages of substrate, and checks that each module
came from there. `test_installed_substrate_boundary.py` starts it with `-I -S -B` and a folder for
its records, so its path holds only what it adds itself, before the imports that need it."""

from __future__ import annotations

import asyncio
import importlib.util
import json
import sys
import sysconfig
import tomllib
from collections.abc import AsyncIterator
from importlib.metadata import distribution
from pathlib import Path
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
UI = HERE.parents[1]
SITE = Path(sysconfig.get_path("purelib")).resolve()
sys.path.extend([str(SITE), str(UI), str(HERE)])

import substrate  # noqa: E402
from disposable_checkout import DISTRIBUTION, package_contents  # noqa: E402
from msgspec import Struct  # noqa: E402
from substrate import Initial, Producer, Runtime, Topology, read_record  # noqa: E402
from substrate_language_models.deterministic_responder import DeterministicResponder  # noqa: E402

from topologies.session.configuration import SessionConfig  # noqa: E402
from topologies.session.events import UserMessage  # noqa: E402
from topologies.session.language_analysis import view  # noqa: E402
from topologies.session.topology import SessionTopology  # noqa: E402
from topologies.session.session_inputs.input_producer import SESSION_INPUT  # noqa: E402

USER_TEXT = "Where is the setting?"
MODEL_TEXT = "The setting is in the configuration file."


class BoundaryMessage(Struct, frozen=True):
    text: str


async def _emit_message(_inputs: object) -> AsyncIterator[BoundaryMessage]:
    yield BoundaryMessage("Installed runtime")


def _checkout() -> Path:
    project = tomllib.loads((UI / "pyproject.toml").read_text())
    pin = project["tool"]["uv"]["sources"][DISTRIBUTION]
    assert not pin.get("editable", False)
    return (UI / pin["path"]).resolve()


def _verify_distribution(checkout: Path, version: str) -> None:
    installed = distribution(DISTRIBUTION)
    metadata = next(
        path for path in installed.files or () if path.as_posix().endswith(".dist-info/METADATA")
    )
    assert Path(installed.locate_file(metadata)).resolve().is_relative_to(SITE)
    assert installed.metadata["Name"] == DISTRIBUTION
    assert installed.read_text("WHEEL")
    provenance = json.loads(installed.read_text("direct_url.json") or "{}")
    url = urlsplit(provenance["url"])
    assert url.scheme == "file" and Path(unquote(url.path)).resolve() == checkout
    assert not provenance["dir_info"].get("editable", False)
    assert installed.version == version
    origin = Path(installed.locate_file("substrate/__init__.py")).resolve()
    assert origin == SITE / "substrate" / "__init__.py"


def _verify_packages(checkout: Path, packages: list[str]) -> None:
    found = importlib.util.find_spec("substrate")
    assert found and found.origin
    assert Path(found.origin).resolve() == SITE / "substrate" / "__init__.py"
    assert Path(substrate.__file__).resolve() == SITE / "substrate" / "__init__.py"
    for path in packages:
        current = package_contents(checkout / path)
        assert current and package_contents(SITE / Path(path).name) == current, (
            f"The installed {Path(path).name} differs from the UI pin. "
            "Refresh it with scripts/release/install-local-substrate.sh."
        )


async def _run_a_topology(root: Path) -> None:
    producer = Producer(_emit_message, (BoundaryMessage,), deterministic=True)
    topology = Topology(producers=(producer,), initial=(Initial(producer, {}),))
    assert (await topology.run(root, persistent=True)).status == "finalised"
    messages = [event for event in read_record(root) if event["kind"] == "BoundaryMessage"]
    assert [message["payload"] for message in messages] == [{"text": "Installed runtime"}]


async def _run_a_session(root: Path, workspace: Path) -> None:
    assert Path(view.__file__).resolve().is_relative_to(UI / "topologies" / "session")
    assert importlib.util.find_spec("substrate.language") is None
    message = UserMessage(
        text=USER_TEXT, turn_index=0, assembled_prompt=USER_TEXT, slash_source="chat"
    )
    session = SessionTopology(
        config=SessionConfig(
            driver=DeterministicResponder(menu=[MODEL_TEXT]),
            driver_name="deterministic",
            context_window=4096,
            max_output_tokens=2048,
            seed="",
            tools={},
            session_id="s_installed_boundary",
            workspace_path=str(workspace),
            language=True,
        )
    )
    result = await Runtime(root, persistent=True).resume_with(
        session, Initial(SESSION_INPUT, message)
    )
    assert result.status == "paused"


def _verify_the_session(root: Path) -> None:
    events = list(read_record(root))
    (reply,) = [event for event in events if event["kind"] == "ModelReply"]
    (returned,) = [event for event in events if event["kind"] == "Returned"]
    assert reply["payload"]["text"] == MODEL_TEXT
    assert returned["payload"] == {"turn_index": 0, "reason": "replied", "detail": ""}
    profiles = [event for event in events if event["kind"] == "LanguageProfile"]
    assert [
        (profile["payload"]["stream"], profile["payload"]["pairing"]) for profile in profiles
    ] == [("user", None), ("model", None), ("relation", "final"), ("relation", "turn")]
    assert all(reply["seq"] < profile["seq"] < returned["seq"] for profile in profiles)
    language = view.language_view(root)
    for stream, words in (("user", 4), ("model", 7)):
        points = language["lanes"][stream]["words"]["points"]
        assert [(point["turn"], point["value"]) for point in points] == [(0, words)]


def _verify_where_modules_came_from(checkout: Path, packages: list[str]) -> None:
    assert all(entry and not Path(entry).resolve().is_relative_to(checkout) for entry in sys.path)
    installed = {Path(path).name for path in packages}
    for name, module in sys.modules.copy().items():
        package = name.partition(".")[0]
        if package in installed:
            assert Path(str(module.__file__)).resolve().is_relative_to(SITE / package), name


def probe(root: Path) -> None:
    assert sys.flags.isolated and sys.flags.no_site
    environment = (UI / ".venv").resolve()
    assert Path(sys.prefix).resolve() == environment
    assert SITE.is_relative_to(environment)
    checkout = _checkout()
    assert not root.is_relative_to(checkout) and not root.is_relative_to(UI)
    library = tomllib.loads((checkout / "pyproject.toml").read_text())
    packages = library["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"]
    _verify_distribution(checkout, library["project"]["version"])
    _verify_packages(checkout, packages)
    asyncio.run(_run_a_topology(root / "basic"))
    asyncio.run(_run_a_session(root / "session", root))
    _verify_the_session(root / "session")
    _verify_where_modules_came_from(checkout, packages)


if __name__ == "__main__":
    probe(Path(sys.argv[1]).resolve())

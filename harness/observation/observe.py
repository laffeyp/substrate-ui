# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Plays each scene against a served daemon of a checkout and writes what it answered, which trace
tags it wrote with their payloads, and each record's kinds in order, under stable names. With
`--compare` it plays two checkouts and prints each step that differs; exit 1 when one does.
Select `--scene shared_store` alone with `--compare MAIN_UI BRANCH_UI` for a sequential handoff
of one temporary store, with each checkout beside its own substrate directory."""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import tempfile
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
OWN_CHECKOUT = HERE.parent.parent
sys.path[:0] = [str(HERE), str(OWN_CHECKOUT / "tests"), str(OWN_CHECKOUT)]

from _quit_daemon import DEAD_MODEL_HOST, QuitDaemon, wait_for_store_scan  # noqa: E402
from scene import Scene, SceneFunction  # noqa: E402
from scene_list import SCENES  # noqa: E402
from scene_report import differences  # noqa: E402
from shared_store import play_shared_store  # noqa: E402
from stable_names import StableNames  # noqa: E402


def play(name: str, scene_function: SceneFunction, checkout: Path, python: str) -> dict[str, Any]:
    root = Path(tempfile.mkdtemp(prefix="obs-"))
    started = time.monotonic()
    daemon = QuitDaemon(
        root,
        repository=checkout,
        python=python,
        extra_environment={"OLLAMA_BASE_URL": DEAD_MODEL_HOST},
    )
    scene = Scene(name, daemon, StableNames([root, checkout, checkout.parent / "substrate"]))
    failure = ""
    try:
        with daemon:
            try:
                wait_for_store_scan(daemon)
                scene_function(scene)
            finally:
                daemon.quit()
            scene.trace()
    except Exception as error:  # noqa: BLE001 — a scene that fails is a result of the run
        failure = f"{type(error).__name__}: {error}"
        scene.steps.append(["failed", {"error": scene.names.text(failure)}])
        print(traceback.format_exc(), file=sys.stderr)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    return {
        "steps": scene.steps,
        "seconds": round(time.monotonic() - started, 1),
        "failed": failure,
    }


def play_all(checkout: Path, names: list[str], python: str, jobs: int) -> dict[str, Any]:
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        futures = {name: pool.submit(play, name, SCENES[name], checkout, python) for name in names}
        return {name: future.result() for name, future in futures.items()}


def default_python(checkout: Path) -> str:
    own = checkout.parent / "substrate" / ".venv" / "bin" / "python3"
    return str(own) if own.exists() else sys.executable


def write_recording(recording: dict[str, Any], folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for name, played in recording.items():
        (folder / f"{name}.json").write_text(json.dumps(played, indent=1, sort_keys=True))


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkouts", nargs="*", type=Path, help="one checkout to play")
    parser.add_argument("--compare", nargs=2, type=Path, metavar=("A", "B"))
    parser.add_argument(
        "--scene", action="append", choices=sorted([*SCENES, "shared_store"]), dest="scenes"
    )
    parser.add_argument("--out", type=Path, help="folder to write each scene's recording into")
    parser.add_argument("--python", help="interpreter that runs the daemons")
    parser.add_argument("--jobs", type=int, default=4)
    parser.add_argument("--list", action="store_true")
    chosen = parser.parse_args()
    if "shared_store" in (chosen.scenes or []) and (
        not chosen.compare or chosen.scenes != ["shared_store"] or chosen.checkouts
    ):
        parser.error("use --scene shared_store alone with --compare MAIN_UI BRANCH_UI")
    return chosen


def main() -> int:
    chosen = arguments()
    if chosen.list:
        print("\n".join([*SCENES, "shared_store"]))
        return 0
    names = chosen.scenes or list(SCENES)
    targets = [path.resolve() for path in (chosen.compare or chosen.checkouts or [OWN_CHECKOUT])]
    if names == ["shared_store"]:
        played = play_shared_store(
            targets[0],
            targets[1],
            chosen.python or default_python(targets[0]),
            chosen.python or default_python(targets[1]),
        )
        if chosen.out:
            write_recording({"shared_store": played}, chosen.out)
        print(played["failed"] or "main read every session and the full two-run record")
        return 1 if played["failed"] else 0
    with ThreadPoolExecutor(max_workers=len(targets)) as pool:
        futures = [
            pool.submit(
                play_all, target, names, chosen.python or default_python(target), chosen.jobs
            )
            for target in targets
        ]
        recordings = [future.result() for future in futures]
    sides = ["A", "B"] if chosen.compare else [""]
    for target, recording, side in zip(targets, recordings, sides, strict=True):
        slowest = max(played["seconds"] for played in recording.values())
        print(f"{target}: {len(recording)} scenes, slowest {slowest}s", file=sys.stderr)
        if chosen.out:
            write_recording(recording, chosen.out / side)
    if not chosen.compare:
        failed = [name for name, played in recordings[0].items() if played["failed"]]
        print("failed: " + ", ".join(failed) if failed else "every scene played")
        return 1 if failed else 0
    lines = differences(*recordings)
    print("\n".join(lines) if lines else "no step differs")
    return 1 if lines else 0


if __name__ == "__main__":
    sys.exit(main())

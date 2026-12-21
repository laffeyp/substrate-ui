# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A second daemon leaves a live owner alone, and takes over from one whose app has died."""

from __future__ import annotations

import http.client
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from support.quit_daemon import (
    REPOSITORY,
    QuitDaemon,
    post_without_waiting,
    process_alive,
    wait_for,
    wait_for_store_scan,
)
from topologies.session.session_management.session_catalog.manifest import SessionStatus


@pytest.fixture
def root() -> Iterator[Path]:
    with tempfile.TemporaryDirectory(dir="/tmp") as folder:
        yield Path(folder)


def read_socket(socket_path: Path, route: str) -> dict[str, Any]:
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as connection:
        connection.settimeout(5)
        connection.connect(str(socket_path))
        connection.sendall(f"GET {route} HTTP/1.0\r\n\r\n".encode())
        with http.client.HTTPResponse(connection) as response:
            response.begin()
            assert response.status == 200
            return json.loads(response.read())


def assert_refused(root: Path, store: Path, socket_path: Path) -> None:
    trace = root / "second-trace"
    trace.mkdir()
    capture = trace / "server.jsonl"
    environment = {
        key: value for key, value in os.environ.items() if not key.startswith("SUBSTRATE_")
    }
    environment.update(
        HOME=str(root / "home"),
        SUBSTRATE_HOME=str(store),
        SUBSTRATE_DAEMON_SOCK=str(socket_path),
        SUBSTRATE_TRACE_DIR=str(trace),
        SUBSTRATE_BOOT_ID="second",
    )
    with subprocess.Popen(
        [sys.executable, str(REPOSITORY / "server.py"), "--port", "0"],
        cwd=root,
        env=environment,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    ) as process:
        try:
            wait_for(
                lambda: (
                    process.poll() is not None
                    or (capture.exists() and '"STORE_SCANNED"' in capture.read_text())
                ),
                "second daemon refused or scanned",
                seconds=30,
            )
            assert process.poll() is not None, capture.read_text()
            output, error = process.communicate(timeout=5)
            assert process.returncode == 1, (output, error)
            assert "another daemon" in error and str(store) in error, error
            assert "substrate-ui port=" not in output
            assert '"STORE_SCANNED"' not in capture.read_text()
        finally:
            if process.poll() is None:
                process.kill()


def resume_once_waited_for(owner: QuitDaemon, second: Path) -> None:
    output = second / "daemon.out"
    try:
        wait_for(
            lambda: output.exists() and "waiting for the last server" in output.read_text(),
            "the new daemon waited",
            seconds=20,
        )
    finally:
        assert owner._process is not None
        owner._process.send_signal(signal.SIGCONT)


@pytest.fixture
def owning_app() -> Iterator[subprocess.Popen[bytes]]:
    with subprocess.Popen(["/bin/sleep", "300"]) as app:
        try:
            yield app
        finally:
            app.kill()


def test_second_daemon_preserves_the_owners_running_session(root: Path) -> None:
    with QuitDaemon(root) as owner:
        wait_for_store_scan(owner)
        socket_path = root / "d.sock"
        identity = socket_path.stat()
        workspace = root / "workspace"
        workspace.mkdir()
        status, created = owner.call(
            "POST",
            "/api/session",
            {"driver": "claude", "workspace": str(workspace), "make_repository": False},
        )
        assert status == 200, created
        session_id = created["session_id"]
        route = f"/api/session/{session_id}"
        turn = threading.Thread(
            target=post_without_waiting,
            args=(owner, route + "/turn", {"text": "HELDRUN"}, []),
            daemon=True,
        )
        turn.start()
        driver = owner.wait_for_run_driver()
        manifest = owner.state_home / "sessions" / session_id / "manifest.json"
        before = manifest.read_bytes()
        assert json.loads(before)["status"] == SessionStatus.RUNNING
        assert_refused(root, owner.state_home, socket_path)
        assert os.path.samestat(identity, socket_path.stat())
        assert manifest.read_bytes() == before
        read_socket(socket_path, "/api/applications")
        assert read_socket(socket_path, route)["status"] == SessionStatus.RUNNING
        assert turn.is_alive() and process_alive(driver)
    turn.join(5)


@pytest.mark.parametrize("tcp_only", [False, True])
def test_store_is_held_even_with_a_different_socket(root: Path, *, tcp_only: bool) -> None:
    folder = root / ("x" * 120 if tcp_only else "owner")
    with QuitDaemon(folder) as owner:
        wait_for_store_scan(owner)
        assert (folder / "d.sock").is_socket() is not tcp_only
        assert_refused(folder, owner.state_home, root / "another.sock")
        assert owner.call("GET", "/api/applications")[0] == 200


def test_answering_socket_is_protected_even_without_a_lock_in_the_store(root: Path) -> None:
    with QuitDaemon(root) as owner:
        wait_for_store_scan(owner)
        store = root / "unlocked"
        store.mkdir()
        socket_path = root / "d.sock"
        assert_refused(root, store, socket_path)
        assert not (store / "sessions").exists()
        read_socket(socket_path, "/api/applications")


def test_restart_after_a_killed_daemon_reclaims_its_abandoned_socket(root: Path) -> None:
    with QuitDaemon(root) as owner:
        wait_for_store_scan(owner)
    socket_path = root / "d.sock"
    assert socket_path.is_socket()
    with QuitDaemon(root) as restarted:
        wait_for(
            lambda: (root / "trace/server.jsonl").read_text().count('"STORE_SCANNED"') == 2,
            "the replacement daemon scanned the same store",
            seconds=30,
        )
        read_socket(socket_path, "/api/applications")
        assert restarted.quit().code == 0


def test_a_daemon_whose_app_is_alive_keeps_its_store(
    root: Path, owning_app: subprocess.Popen[bytes]
) -> None:
    parent = {"SUBSTRATE_PARENT_PID": str(owning_app.pid)}
    with QuitDaemon(root, extra_environment=parent) as owner:
        wait_for_store_scan(owner)
        assert_refused(root, owner.state_home, root / "another.sock")
        assert owner.call("GET", "/api/applications")[0] == 200


def test_a_daemon_started_after_a_crash_waits_for_the_last_one_to_stop(
    root: Path, owning_app: subprocess.Popen[bytes]
) -> None:
    parent = {"SUBSTRATE_PARENT_PID": str(owning_app.pid)}
    with QuitDaemon(root / "first", extra_environment=parent) as owner:
        wait_for_store_scan(owner)
        assert owner._process is not None
        owner._process.send_signal(signal.SIGSTOP)
        owning_app.kill()
        owning_app.wait()
        second = root / "second"
        second.mkdir()
        (second / "state").symlink_to(owner.state_home)
        resumed = threading.Thread(target=resume_once_waited_for, args=(owner, second), daemon=True)
        resumed.start()
        with QuitDaemon(second) as restarted:
            assert restarted.call("GET", "/api/applications")[0] == 200
            assert owner._process.wait(timeout=10) == 0
        resumed.join(5)

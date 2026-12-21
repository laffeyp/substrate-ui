# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Path-jailed file tools, a sandbox-exec bash tool and a urlopen stub for live-model tool tests."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from msgspec.structs import replace
from functools import partial
from pathlib import Path
from typing import Any
from unittest.mock import patch
from urllib.request import Request

from substrate_tools.tool import Tool, ToolContext
from substrate_tools.file_tools import (
    EditFile,
    Glob,
    Grep,
    ListDir,
    ReadFile,
    WriteFile,
    edit_file,
    glob,
    grep,
    list_dir,
    read_file,
    write_file,
)
from substrate_tools.shell_tool import Bash
from substrate_tools.background_tasks import TaskTable
from substrate import substrate_home
from substrate_tools.suite import file_and_shell_suite

__all__ = [
    "PathEscapeError",
    "sandboxed_fs_tools",
    "sandbox_exec_bash",
    "sandbox_exec_available",
    "stub_urlopen",
]


class PathEscapeError(ValueError):
    pass


def _jail(root: Path, path: str) -> Path:
    resolved = (root / path).resolve()
    root_resolved = root.resolve()
    if resolved == root_resolved:
        return resolved
    if not str(resolved).startswith(str(root_resolved) + os.sep):
        raise PathEscapeError(f"path {resolved!r} escapes sandbox workspace {root_resolved!r}")
    return resolved


def _sandboxed_read_file(root: Path, a: ReadFile, ctx: ToolContext | None = None) -> str:
    jailed = _jail(root, a.path)
    return read_file(jailed.parent, replace(a, path=jailed.name))


def _sandboxed_list_dir(root: Path, a: ListDir, ctx: ToolContext | None = None) -> list[str]:
    jailed = _jail(root, a.path)
    return list_dir(jailed.parent, replace(a, path=jailed.name))


def _sandboxed_glob(root: Path, a: Glob, ctx: ToolContext | None = None) -> list[str]:
    if a.root != ".":
        _jail(root, a.root)
    return glob(root, a)


def _sandboxed_grep(root: Path, a: Grep, ctx: ToolContext | None = None) -> list[str]:
    if a.path != ".":
        _jail(root, a.path)
    return grep(root, a)


def _sandboxed_edit_file(root: Path, a: EditFile, ctx: ToolContext | None = None) -> str:
    _jail(root, a.path)
    return edit_file(root, a)


def _sandboxed_write_file(root: Path, a: WriteFile, ctx: ToolContext | None = None) -> str:
    _jail(root, a.path)
    return write_file(root, a)


def sandboxed_fs_tools(root: Path) -> dict[str, Tool]:
    product = file_and_shell_suite(
        root,
        owner="sandbox",
        tasks=TaskTable(substrate_home() / "bash"),
        environment_exclusions=frozenset(),
    )
    return {
        "read_file": Tool(
            "read_file",
            product["read_file"].describe,
            False,
            partial(_sandboxed_read_file, root),
            args_type=ReadFile,
        ),
        "list_dir": Tool(
            "list_dir",
            product["list_dir"].describe,
            False,
            partial(_sandboxed_list_dir, root),
            args_type=ListDir,
        ),
        "glob": Tool(
            "glob",
            product["glob"].describe,
            False,
            partial(_sandboxed_glob, root),
            args_type=Glob,
        ),
        "grep": Tool(
            "grep",
            product["grep"].describe,
            False,
            partial(_sandboxed_grep, root),
            args_type=Grep,
        ),
        "edit_file": Tool(
            "edit_file",
            product["edit_file"].describe,
            False,
            partial(_sandboxed_edit_file, root),
            args_type=EditFile,
        ),
        "write_file": Tool(
            "write_file",
            product["write_file"].describe,
            False,
            partial(_sandboxed_write_file, root),
            args_type=WriteFile,
        ),
    }


def sandbox_exec_available() -> bool:
    return sys.platform == "darwin" and shutil.which("sandbox-exec") is not None


def _sandbox_profile(root: Path) -> str:
    root_abs = str(root.resolve())
    return (
        f"(version 1)\n"
        f"(deny default)\n"
        f"(allow process*)\n"
        f"(allow sysctl-read)\n"
        f"(allow signal (target self))\n"
        f"(allow file-read* file-read-metadata)\n"
        f'(allow file-write* (subpath "{root_abs}"))\n'
        f'(allow file-write-create file-write-data (subpath "{root_abs}"))\n'
        f"(deny network*)\n"
    )


def _sandbox_exec_bash_impl(root: Path, a: Bash, ctx: ToolContext | None = None) -> dict[str, Any]:
    profile = _sandbox_profile(root)
    cmd = [
        "/usr/bin/sandbox-exec",
        "-p",
        profile,
        "/bin/sh",
        "-c",
        str(a.cmd),
    ]
    proc = subprocess.run(  # noqa: S603 — controlled arg vector
        cmd, capture_output=True, text=True, timeout=60, cwd=str(root)
    )
    return {
        "exit": proc.returncode,
        "stdout": proc.stdout[:8000],
        "stderr": proc.stderr[:2000],
    }


def sandbox_exec_bash(root: Path) -> Tool:
    if not sandbox_exec_available():
        raise RuntimeError("sandbox_exec_bash requires macOS with /usr/bin/sandbox-exec")
    return Tool(
        "bash",
        "bash(cmd) -> {exit, stdout, stderr}",
        False,
        partial(_sandbox_exec_bash_impl, root),
        args_type=Bash,
    )


@contextmanager
def stub_urlopen(handler: Callable[[str], bytes]) -> Iterator[None]:

    class _Response:
        def __init__(self, body: bytes) -> None:
            self._body = body
            self.headers = {"Content-Length": str(len(body))}

        def read(self, amt: int | None = None) -> bytes:
            if amt is None:
                return self._body
            return self._body[:amt]

        def __enter__(self) -> "_Response":
            return self

        def __exit__(self, *_exc: object) -> None:
            return None

    def _stub(request: str | Request, *_args: object, **_kwargs: object) -> _Response:
        url = request if isinstance(request, str) else request.full_url
        return _Response(handler(url))

    with patch("urllib.request.urlopen", _stub):
        yield

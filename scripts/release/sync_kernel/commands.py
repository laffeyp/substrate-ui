# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The programs an update runs, each from the app's checkout."""

from __future__ import annotations

import subprocess
from collections.abc import Mapping
from pathlib import Path

from .exceptions import UpdateError


class Commands:
    def __init__(self, checkout: Path) -> None:
        self._checkout = checkout

    def run(
        self,
        *words: str | Path,
        environment: Mapping[str, str] | None = None,
        timeout: float | None = None,
    ) -> None:
        self._execute(words, environment, timeout, None)

    def output_of(
        self,
        *words: str | Path,
        environment: Mapping[str, str] | None = None,
        timeout: float | None = None,
    ) -> subprocess.CompletedProcess[str]:
        return self._execute(words, environment, timeout, subprocess.PIPE)

    def _execute(
        self,
        words: tuple[str | Path, ...],
        environment: Mapping[str, str] | None,
        timeout: float | None,
        streams: int | None,
    ) -> subprocess.CompletedProcess[str]:
        try:
            return subprocess.run(
                words,
                cwd=self._checkout,
                env=environment,
                timeout=timeout,
                check=True,
                text=True,
                errors="surrogateescape",
                stdout=streams,
                stderr=streams,
            )
        except subprocess.CalledProcessError as error:
            details = (error.stderr or error.stdout or "").strip()
            suffix = f": {details}" if details else ""
            command = " ".join(str(word) for word in words[:3] if not str(word).startswith("-"))
            raise UpdateError(f"{command} exited {error.returncode}{suffix}") from error

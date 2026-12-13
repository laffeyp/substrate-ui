# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""How the command line reports: its exit codes and its standard-error console."""

from __future__ import annotations

from rich.console import Console

EXIT_OK = 0
EXIT_FAILED = 1
EXIT_CONFIG = 64

console = Console(stderr=True, markup=False)

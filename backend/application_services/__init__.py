# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The program's shared owners, each built once, and the stop that ends their work at the quit."""

from backend.application_services.owners import ProgramOwners
from backend.application_services.shutdown import ProgramStop, StopCounts

__all__ = ["ProgramOwners", "ProgramStop", "StopCounts"]

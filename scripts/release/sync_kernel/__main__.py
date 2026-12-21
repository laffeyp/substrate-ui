# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Start an update of the installed app, for `scripts/release/sync-kernel.sh`."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sync_kernel.commands import Commands
from sync_kernel.update import main

if __name__ == "__main__":
    checkout = Path(sys.argv[1])
    main(checkout, sys.argv[2:], Commands(checkout))

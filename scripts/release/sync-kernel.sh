#!/bin/bash
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
# Rebuild the installed app of this checkout's commit with the substrate beside it, and replace it.
# Run from a terminal outside Substrate. Successful replacement restarts the app.
# SUBSTRATE_APP selects the install name. SUBSTRATE_APPLICATIONS_DIR selects its parent.
set -euo pipefail

repo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)"
exec "$repo/.venv/bin/python" -I -B "$repo/scripts/release/sync_kernel" "$repo" "$@" </dev/null
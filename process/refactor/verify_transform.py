#!/usr/bin/env python3
"""Verify the mechanical R3-011 result against HEAD and the accepted ledgers."""

import json
import os
import sys

sys.dont_write_bytecode = True

from apply_manifest import Manifest, Pair, Refusal, build_plan, describe, digest, parser, preflight, require


def verify(pair, plan):
    pair.check_heads()
    pair.check_status(plan.changed)
    for entry in sorted(plan.removals):
        require(not os.path.lexists(pair.path(entry)),
                f"source should be absent after transform: {describe(entry)}")
    for entry, info in sorted(pair.baseline.items()):
        if entry not in plan.changed:
            pair.check_file(entry, info.sha256, info.mode, info.symlink_target)
    for entry, output in sorted(plan.writes.items()):
        pair.check_file(entry, digest(output.data), output.mode)


def main():
    cli = parser(__doc__)
    cli.add_argument("--dry-run", action="store_true",
                     help="verify the preflight and plan against the unchanged baseline")
    cli.add_argument("--require-complete", action="store_true",
                     help="refuse pending items in this plan; later sprint acceptance is separate")
    args = cli.parse_args()
    try:
        pair = Pair(args)
        manifest = Manifest(args.manifest_root)
        with pair.locked():
            plan = build_plan(pair, manifest)
            if args.dry_run:
                preflight(pair, plan)
            else:
                verify(pair, plan)
        summary = plan.summary()
        summary["verified"] = "preflight" if args.dry_run else "mechanical-transform"
        summary["complete"] = not plan.pending
        print(json.dumps(summary, indent=2, sort_keys=True))
        require(not args.require_complete or not plan.pending,
                f"completion check has {len(plan.pending)} pending items; see the plan")
        return 0
    except (Refusal, OSError, ValueError, KeyError, TypeError, SyntaxError) as exc:
        print(f"refused: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

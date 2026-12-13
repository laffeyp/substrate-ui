"""Report every path a layer plan sends into a folder another layer plan owns, where the owner's plan never names it."""

import collections
import pathlib
import re
import sys

LAYERS = pathlib.Path(__file__).parent.parent / "layers"
OWNERS = [  # path prefix, owning plan stem (first match wins)
    ("orchestration/", "orchestration"),
    ("daemon/", "daemon"),
    ("substrate/agents/", "agent-library"),
    ("agents/", "agent-library"),
    ("web/controller/", "controller"), ("web/transport/", "controller"), ("web/vocabulary/", "controller"),
    ("web/instrumentation/", "controller"), ("web/display_settings/", "controller"),
    ("web/window/", "window-editor"), ("web/editor/", "window-editor"), ("web/views/", "window-editor"),
    ("web/surface/", "window-editor"),
    ("electron/main/", "electron-main"),
    ("electron/window_host/", "hosts-workspace"), ("electron/service_host/", "hosts-workspace"),
    ("electron/link/", "hosts-workspace"),
]
PATH = re.compile(r"`((?:substrate-ui/|substrate/src/)?(?:[\w.-]+/)+[\w.-]+\.(?:py|ts|tsx))`")
texts = {p.stem.replace("PLAN-2026-12-10-master-refactor-", ""): p.read_text() for p in LAYERS.glob("*.md")}


def owner_of(path):
    bare = re.sub(r"^(substrate-ui/|substrate/src/)", "", path)
    for prefix, owner in OWNERS:
        if bare.startswith(prefix):
            return owner, bare
    return None, bare


gaps = collections.defaultdict(set)
for plan, text in texts.items():
    for path in set(PATH.findall(text)):
        owner, bare = owner_of(path)
        if owner and not plan.startswith(owner) and bare not in texts[owner] and bare.split("/", 1)[-1] not in texts[owner]:
            gaps[(plan, owner)].add(bare)
total = sum(len(v) for v in gaps.values())
print(f"paths sent across a seam that the owning plan never names: {total}")
for (plan, owner), paths in sorted(gaps.items()):
    print(f"\n{plan} -> {owner} ({len(paths)})")
    for path in sorted(paths):
        print("  ", path)
sys.exit(1 if total else 0)

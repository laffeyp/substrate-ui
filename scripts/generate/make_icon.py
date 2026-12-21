# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Build build/icon.icns, the app's icon, from the mascot's picture.

The source is a 1024 x 1024 PNG, MASCOT-canonical-oref.png in substrate-art. macOS does not round an
app's icon, so the picture is placed on Apple's icon grid: an 824 x 824 rounded rectangle (corner
radius about 185) in the middle of a transparent 1024 canvas. `iconutil` then packs the ten standard
sizes into an .icns.

It needs Pillow (`python3 -m pip install pillow`) and macOS's `iconutil`. The icon is committed, so
a release needs neither.

  python3 scripts/generate/make_icon.py <mascot.png>
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

REPO = Path(__file__).resolve().parents[2]
USAGE = "usage: python3 scripts/generate/make_icon.py <mascot.png>  (a 1024 x 1024 PNG, e.g. substrate-art/MASCOT-canonical-oref.png)"
OUT = REPO / "build" / "icon.icns"
PREVIEW = REPO / "build" / "icon-1024.png"
CANVAS, ART, RADIUS = 1024, 824, 185
ICON_SIZES = (16, 32, 128, 256, 512)


def on_the_icon_grid(picture: Image.Image) -> Image.Image:
    art = picture.convert("RGBA").resize((ART, ART), Image.LANCZOS)
    mask = Image.new("L", (ART, ART), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, ART - 1, ART - 1), radius=RADIUS, fill=255)
    art.putalpha(mask)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    margin = (CANVAS - ART) // 2
    canvas.paste(art, (margin, margin), art)
    return canvas


def save_sizes(icon: Image.Image, iconset: Path) -> None:
    for size in ICON_SIZES:
        icon.resize((size, size), Image.LANCZOS).save(iconset / f"icon_{size}x{size}.png")
        double = icon.resize((size * 2, size * 2), Image.LANCZOS)
        double.save(iconset / f"icon_{size}x{size}@2x.png")


def pack(icon: Image.Image) -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        iconset = Path(folder) / "icon.iconset"
        iconset.mkdir()
        save_sizes(icon, iconset)
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(OUT)], check=True)


def source_named_by(arguments: list[str]) -> Path:
    source = Path(arguments[0]).resolve()
    if not source.is_file():
        raise SystemExit(f"make_icon: {source} is not a file\n{USAGE}")
    if shutil.which("iconutil") is None:
        raise SystemExit("make_icon: iconutil not found (macOS only)")
    return source


def main(arguments: list[str]) -> int:
    if not arguments:
        print(USAGE, file=sys.stderr)
        return 1
    source = source_named_by(arguments)
    with Image.open(source) as picture:
        icon = on_the_icon_grid(picture)
    pack(icon)
    icon.save(PREVIEW)
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes) from {source.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

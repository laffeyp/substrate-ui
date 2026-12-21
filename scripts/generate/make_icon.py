# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Build build/icon.icns from the canonical mascot (UI sprint 097; review 2026-09-28 F10).

The packaged app shipped Electron's default icon. Source: a 1024 x 1024 mascot PNG, passed as the
first argument (the canonical file is MASCOT-canonical-oref.png in substrate-art). macOS does not
round app icons itself, so the artwork is placed on Apple's icon grid: an 824 x 824 rounded
rectangle (corner radius ~185) centred on a transparent 1024 canvas, then `iconutil` packs the ten
standard sizes into an .icns.

Needs Pillow (`python3 -m pip install pillow`) and macOS `iconutil`. The output is committed, so a
release build does not depend on either.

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
CANVAS, ART, RADIUS = 1024, 824, 185


def master(source_path: Path) -> Image.Image:
    art = Image.open(source_path).convert("RGBA").resize((ART, ART), Image.LANCZOS)
    mask = Image.new("L", (ART, ART), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, ART - 1, ART - 1), radius=RADIUS, fill=255)
    art.putalpha(mask)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    off = (CANVAS - ART) // 2
    canvas.paste(art, (off, off), art)
    return canvas


def main(source_path: Path) -> None:
    img = master(source_path)
    with tempfile.TemporaryDirectory() as d:
        iconset = Path(d) / "icon.iconset"
        iconset.mkdir()
        for size in (16, 32, 128, 256, 512):
            img.resize((size, size), Image.LANCZOS).save(iconset / f"icon_{size}x{size}.png")
            img.resize((size * 2, size * 2), Image.LANCZOS).save(
                iconset / f"icon_{size}x{size}@2x.png"
            )
        OUT.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(OUT)], check=True)
    img.save(REPO / "build" / "icon-1024.png")
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes) from {source_path.name}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(USAGE, file=sys.stderr)
        raise SystemExit(1)
    source = Path(sys.argv[1]).resolve()
    if not source.is_file():
        raise SystemExit(f"make_icon: {source} is not a file\n{USAGE}")
    if shutil.which("iconutil") is None:
        raise SystemExit("make_icon: iconutil not found (macOS only)")
    main(source)

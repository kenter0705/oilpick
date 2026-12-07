#!/usr/bin/env python3
"""Build real PWA PNG install icons from the user-supplied Oilpick nozzle image."""
from __future__ import annotations
import base64
import io
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "icons/oilpick-logo-source.webp.base64"
OUT = ROOT / "icons"


def main():
    raw = base64.b64decode(SOURCE.read_text(encoding="ascii").strip(), validate=True)
    original = Image.open(io.BytesIO(raw)).convert("RGBA")
    # Crop the decorative outer blue field; preserve the original green nozzle,
    # won symbol, white frame and Korean wordmark.
    w, h = original.size
    left, top, right, bottom = (round(w * f) for f in (0.08, 0.07, 0.92, 0.93))
    logo = original.crop((left, top, right, bottom))
    if logo.width != logo.height:
        n = min(logo.size)
        logo = logo.crop(((logo.width - n)//2, (logo.height - n)//2,
                          (logo.width+n)//2, (logo.height+n)//2))
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (64, 180, 192, 512):
        resized = logo.resize((size, size), Image.Resampling.LANCZOS)
        mask = Image.new("L", (size, size))
        draw = ImageDraw.Draw(mask)
        draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=round(size * 0.105), fill=255)
        resized.putalpha(mask)
        filename = "oilpick-touch-180.png" if size == 180 else f"oilpick-{size}.png"
        resized.save(OUT / filename, format="PNG", optimize=True)
        print(filename, (OUT / filename).stat().st_size, "bytes")


if __name__ == "__main__":
    main()

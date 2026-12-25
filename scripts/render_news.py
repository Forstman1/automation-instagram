#!/usr/bin/env python3
"""News carousels (dates, events, products) in the same art-first style.

Usage: python3 scripts/render_news.py <folder>/carousel.json
Layouts: cover, facts, show (one to three items with labels), ask.
It never touches queue/ or publishing.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render_brandkit as k


def art(img, card_id, focus, h=980):
    """Full-width art, faded out under the headline. focus = vertical centre, 0..1."""
    src = Image.open(k.ART / f"{card_id}.jpg").convert("RGBA")
    scale = max(k.W / src.width, h / src.height)
    src = src.resize((round(src.width * scale), round(src.height * scale)), Image.LANCZOS)
    x = (src.width - k.W) // 2
    y = round((src.height - h) * focus)
    top = src.crop((x, y, x + k.W, y + h))
    fade = Image.new("L", top.size, 255)
    d = ImageDraw.Draw(fade)
    for i in range(280):
        d.line((0, h - 280 + i, k.W, h - 280 + i), fill=255 - int(255 * i / 279))
    top.putalpha(fade)
    img.alpha_composite(top)


def cover(img, s, theme):
    if s.get("cards"):
        ids = s["cards"]
        if len(ids) == 1:
            k.paste_card(img, ids[0], 300, 120, 480, -4)
        elif len(ids) == 3:
            k.paste_card(img, ids[0], 80, 210, 320, 9)
            k.paste_card(img, ids[2], 680, 210, 320, -9)
            k.paste_card(img, ids[1], 355, 140, 370)
        else:
            k.paste_card(img, ids[0], 90, 150, 470, 6)
            k.paste_card(img, ids[1], 520, 150, 470, -6)
    else:
        art(img, s["art"], s.get("focus", 0.3), s.get("height", 980))
    y = 832
    k.slant(img, s["kicker"], 52, k.INK, y, k.CREAM, 0, x=50, plate=k.CREAM, max_w=940)
    k.slant(img, s["headline"], 170, k.WHITE, y + 76, theme, 12)
    k.slant(img, s["sub"], 64, k.YELLOW, y + 312, k.INK, 8)


def facts(img, s, theme):
    """Label and text rows on paper cards, filling the space under the headline."""
    rows = s["rows"]
    heights = []
    for _, body in rows:
        heights.append(104 + 46 * len(k.wrap(body, k.mont(34), 900)))
    y = 320 + max(0, (880 - sum(heights) - 24 * (len(rows) - 1)) // 2)
    for (label, body), h in zip(rows, heights):
        k.box(img, (50, y, 1030, y + h), k.CREAM, 26)
        k.text(img, 90, y + 14, label, k.fit(label, k.anton, 900, 54), theme)
        for j, line in enumerate(k.wrap(body, k.mont(34), 900)):
            k.text(img, 90, y + 90 + j * 46, line, k.mont(34), k.INK)
        y += h + 24
    if s.get("note"):
        k.text(img, k.W / 2, 1226, s["note"], k.fit(s["note"], k.mont, 1000, 26), k.WHITE, anchor="mm")


def show(img, s, theme):
    items = s["items"]
    n = len(items)
    w = 440 if n == 2 else 480
    gap = (k.W - n * w) // (n + 1)
    for i, (cid, label, detail) in enumerate(items):
        x = gap + i * (w + gap)
        h = k.paste_card(img, cid, x, 340, w)
        y = 340 + h + 26
        k.box(img, (x, y, x + w, y + 132), k.CREAM, 20)
        k.text(img, x + w / 2, y + 40, label, k.fit(label, k.anton, w - 30, 48), theme, anchor="mm")
        k.text(img, x + w / 2, y + 96, detail, k.fit(detail, k.mont, w - 30, 30), k.INK, anchor="mm")
    k.captions(img, s.get("bottom", []), 1140)


def ask(img, s, theme):
    ids = s["cards"]
    if len(ids) == 1:
        k.paste_card(img, ids[0], 300, 370, 480, -4)
    else:
        k.paste_card(img, ids[0], 90, 420, 440, 6)
        k.paste_card(img, ids[1], 550, 420, 440, -6)
    k.captions(img, s["bottom"], 1128)


LAYOUTS = {"cover": cover, "facts": facts, "show": show, "ask": ask}


def render(path):
    path = Path(path).resolve()
    spec = json.loads(path.read_text())
    out = path.parent / "media"
    out.mkdir(exist_ok=True)
    theme = k.THEMES[spec.get("theme", "RED")]
    back = k.backdrop(spec["background"])
    total = len(spec["slides"])
    for i, s in enumerate(spec["slides"], 1):
        img = back.copy()
        if s["layout"] != "cover":
            k.headline(img, s["headline"], theme)
        LAYOUTS[s["layout"]](img, s, theme)
        k.footer(img, theme, i == total)
        img.convert("RGB").save(out / f"{i:02d}.jpg", quality=92, optimize=True)
    print(f"Rendered {total} slides to {out}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/render_news.py <folder>/carousel.json")
    render(sys.argv[1])

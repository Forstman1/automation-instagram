#!/usr/bin/env python3
"""Render a 9:16 story card in the same art-first style as the carousels.

Usage: python3 scripts/render_story.py queue/<folder>/story.json

Writes media/01.jpg next to the manifest, then media/01.mp4: the same card for 10 s with background music
(needs ffmpeg). Music: "Carefree" by Kevin MacLeod, CC BY 4.0, which requires the credit line on the card.
Styles: teaser, versus, countdown.
Text and cards stay out of the top 250 px and bottom 300 px, where Instagram puts its own controls.
"""
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

import render_brandkit as kit

W, H = 1080, 1920
MUSIC = kit.ROOT / "assets" / "music" / "carefree.mp3"
# Off until Sami approves a song. Then set MUSIC and CREDIT, turn this on, and point post.json at 01.mp4
WITH_MUSIC = False
CREDIT = 'Music: "Carefree" by Kevin MacLeod (incompetech.com) · CC BY 4.0'


def middle(img, y, value, font, fill, x=W / 2, **kw):
    ImageDraw.Draw(img).text((x, y), value, font=font, fill=fill, anchor="mm", **kw)


def strip(img, y, value, fill=kit.CREAM, color=kit.INK, size=40):
    font = kit.fit(value, lambda s: kit.mont(s, "ExtraBold"), 940, size)
    w = kit.PROBE.textlength(value, font=font) + 64
    kit.box(img, ((W - w) / 2, y, (W + w) / 2, y + 80), fill, 16)
    middle(img, y + 40, value, font, color)


def teaser(img, s, theme):
    """The post's own cover, small, under a NEW POST headline."""
    kit.slant(img, "NEW POST", 170, kit.WHITE, 250, theme, 12)
    cover = Image.open(kit.ROOT / s["cover"]).convert("RGBA").resize((720, 900), Image.LANCZOS)
    cover = cover.rotate(-3, expand=True, resample=Image.BICUBIC)
    img.alpha_composite(cover, ((W - cover.width) // 2, 540))
    strip(img, 1520, s["line"])


def versus(img, s, theme):
    kit.slant(img, s["headline"], 150, kit.WHITE, 260, theme, 12)
    (left, a), (right, b) = s["cards"]
    kit.paste_card(img, left, 50, 620, 475, 4)
    kit.paste_card(img, right, 555, 620, 475, -4)
    middle(img, 960, "VS", kit.anton(130), kit.YELLOW, stroke_width=10, stroke_fill=kit.INK)
    for x, label in ((287, a), (793, b)):
        font = kit.fit(label, kit.anton, 440, 64)
        middle(img, 1365, label, font, kit.WHITE, x=x, stroke_width=6, stroke_fill=kit.INK)
    strip(img, 1480, "Reply with your pick")


def countdown(img, s, theme):
    kit.slant(img, s["headline"], 150, kit.WHITE, 260, theme, 12)
    middle(img, 720, str(s["days"]), kit.anton(500), kit.YELLOW, stroke_width=16, stroke_fill=kit.INK)
    middle(img, 1070, "DAY TO GO" if s["days"] == 1 else "DAYS TO GO", kit.anton(110), kit.WHITE,
           stroke_width=10, stroke_fill=kit.INK)
    kit.paste_card(img, s["card"], 445, 1165, 190, -4)
    strip(img, 1540, s["line"])


STYLES = {"teaser": teaser, "versus": versus, "countdown": countdown}


def render(manifest_path):
    manifest_path = Path(manifest_path).resolve()
    s = json.loads(manifest_path.read_text())
    theme = kit.THEMES.get(s.get("theme", "RED"), kit.RED)
    art = kit.art_crop(s["art"], (W, H))
    img = kit.ImageEnhance.Brightness(art.filter(kit.ImageFilter.GaussianBlur(11))).enhance(0.42)
    STYLES[s["style"]](img, s, theme)
    middle(img, 1645, "@optcgdeckbuilder · Fan page, not affiliated with Bandai", kit.mont(22), kit.WHITE,
           stroke_width=2, stroke_fill=kit.INK)
    if WITH_MUSIC:
        middle(img, 1685, CREDIT, kit.mont(20), kit.WHITE, stroke_width=2, stroke_fill=kit.INK)
    out = manifest_path.parent / "media"
    out.mkdir(exist_ok=True)
    img.convert("RGB").save(out / "01.jpg", quality=92)
    if WITH_MUSIC:
        add_music(out / "01.jpg", out / "01.mp4")
    print(f"Rendered {out / '01.jpg'}")


def add_music(image, video):
    """H.264 + AAC, moov atom at the front, no edit lists: Instagram's story video rules."""
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", "30", "-i", str(image), "-i", str(MUSIC),
        "-t", "10", "-vf", "format=yuv420p", "-c:v", "libx264", "-crf", "20", "-g", "60", "-flags", "+cgop",
        "-af", "loudnorm=I=-16:TP=-1.5,afade=t=in:d=0.3,afade=t=out:st=9:d=1",
        "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart", "-use_editlist", "0", str(video),
    ], check=True)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/render_story.py queue/<folder>/story.json")
    render(sys.argv[1])

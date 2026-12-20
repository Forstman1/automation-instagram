#!/usr/bin/env python3
"""Render a carousel in the OP TCG News brand-kit style.

Usage: python3 scripts/render_brandkit.py drafts/<folder>/carousel.json

The manifest lists slides; each slide has a layout (hero, grid, fan, panel,
<<<<<<< HEAD
price, tag, versions, cta). Output goes to media/01.jpg, 02.jpg, ... next to the manifest.
=======
price, tag, versions, cta, scan). Output goes to media/01.jpg, 02.jpg, ... next to the manifest.
>>>>>>> 8d00756b6b1f6a073e76327e68e4ae34cf258445
It never touches queue/ or publishing.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ImageChops_min = ImageChops.darker

ROOT = Path(__file__).resolve().parent.parent
W, H = 1080, 1350
GOLD = (242, 181, 68)
WHITE = (255, 255, 255)
INK = (24, 18, 10)
FONTS = ROOT / "assets" / "fonts"
KIT = ROOT / "assets" / "brandkit"
LOGO = Image.open(ROOT / "Untitled design (3).png").convert("RGBA")
HAND = Image.open(KIT / "swipe-hand.png").convert("RGBA")
BADGE = Image.open(KIT / "google-play-badge.png").convert("RGBA")
<<<<<<< HEAD
=======
APP_LOGO = Image.open(KIT / "app-logo.png").convert("RGBA")
>>>>>>> 8d00756b6b1f6a073e76327e68e4ae34cf258445


def anton(size):
    return ImageFont.truetype(str(FONTS / "Anton-Regular.ttf"), size)


def mont(size, weight="Bold"):
    font = ImageFont.truetype(str(FONTS / "Montserrat[wght].ttf"), size)
    font.set_variation_by_name(weight)
    return font


def card_path(card_id):
    return ROOT / "assets" / "cards" / f"{card_id}.webp"


def load_card(card_id):
    return Image.open(card_path(card_id)).convert("RGBA")


def shadow_text(img, xy, text, font, fill=WHITE, anchor="la", blur=6, offset=(0, 4), alpha=150):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).text((xy[0] + offset[0], xy[1] + offset[1]), text, font=font, fill=(60, 30, 0, alpha), anchor=anchor)
    img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(blur)))
    ImageDraw.Draw(img).text(xy, text, font=font, fill=fill, anchor=anchor)


def fit(text, maker, max_w, start, minimum=40):
    size = start
    probe = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    while size > minimum and probe.textlength(text, font=maker(size)) > max_w:
        size -= 4
    return maker(size)


def wrap(text, font, max_w):
    probe = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if probe.textlength(trial, font=font) <= max_w:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def background(card_id):
    """Blurred, warm-tinted card art, like the brand-kit backgrounds."""
    art = load_card(card_id).convert("RGB")
    art = art.crop((0, int(art.height * 0.08), art.width, int(art.height * 0.62)))
    scale = max(W / art.width, H / art.height)
    art = art.resize((int(art.width * scale) + 2, int(art.height * scale) + 2), Image.LANCZOS)
    art = art.crop(((art.width - W) // 2, (art.height - H) // 2, (art.width - W) // 2 + W, (art.height - H) // 2 + H))
    art = art.filter(ImageFilter.GaussianBlur(22))
    warm = Image.new("RGB", (W, H), (246, 160, 60))
    art = Image.blend(art, warm, 0.42)
    return art.convert("RGBA")


def band(img, y0, y1, strong=False):
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    d.rectangle([0, y0, W, y1], fill=(250, 196, 92, 150 if strong else 120))
    d.rectangle([0, y0 - 10, W, y0], fill=(255, 236, 214, 150))
    d.rectangle([0, y1, W, y1 + 10], fill=(255, 236, 214, 150))
    img.alpha_composite(over)


def frame(img, headline, top_card=True):
    lg = LOGO.resize((84, 84), Image.LANCZOS)
    font = mont(46, "Bold")
    tw = ImageDraw.Draw(img).textlength("OP TCG NEWS", font=font)
    x0 = int((W - (84 + 18 + tw)) / 2)
    img.alpha_composite(lg, (x0, 22))
    shadow_text(img, (x0 + 102, 66), "OP TCG NEWS", font, anchor="lm", blur=3, offset=(2, 3), alpha=170)
    band(img, 128, 318)
    lines = headline if isinstance(headline, list) else [headline]
    if len(lines) == 1:
        f = fit(lines[0], anton, 980, 168)
        shadow_text(img, (W // 2, 226), lines[0], f, anchor="mm")
    else:
        f = fit(max(lines, key=len), anton, 980, 92)
        shadow_text(img, (W // 2, 178), lines[0], f, anchor="mm")
        shadow_text(img, (W // 2, 272), lines[1], f, anchor="mm")


def bottom(img, lines, swipe=True, badge=False, disclaimer=True):
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    d.rectangle([0, 1118, W, H], fill=(250, 196, 92, 120))
    d.rounded_rectangle([108, 1110, 972, 1122], radius=6, fill=(244, 158, 52, 235))
    img.alpha_composite(over)
    y = 1170
    for i, line in enumerate(lines[:2]):
        f = fit(line, lambda s: mont(s, "ExtraBold"), 1000, 44 if i == 0 else 36, 26)
        shadow_text(img, (40, y), line, f, anchor="lm", blur=3, offset=(2, 3), alpha=170)
        y += 58
    if swipe:
        shadow_text(img, (32, 1296), "SWIPE FOR DETAILS", mont(54, "Bold"), anchor="lm", blur=3, offset=(2, 3), alpha=170)
        img.alpha_composite(HAND.resize((128, 146), Image.LANCZOS), (928, 1192))
    if badge:
        b = BADGE.resize((int(BADGE.width * 1.35), int(BADGE.height * 1.35)), Image.LANCZOS)
        img.alpha_composite(b, (32, 1350 - b.height - 22))
    if disclaimer:
        ImageDraw.Draw(img).text((900, 1338), "Fan page, not affiliated with Bandai", font=mont(17, "SemiBold"), fill=(255, 255, 255, 230), anchor="rs")


def paste_card(img, card_id, x, y, w, angle=0, border=10):
    card = load_card(card_id)
    h = int(w * card.height / card.width)
    card = card.resize((w, h), Image.LANCZOS)
    tile = Image.new("RGBA", (w + 2 * border + 60, h + 2 * border + 60), (0, 0, 0, 0))
    sh = Image.new("RGBA", tile.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([34, 40, 34 + w + 2 * border, 40 + h + 2 * border], radius=18, fill=(70, 30, 0, 120))
    tile.alpha_composite(sh.filter(ImageFilter.GaussianBlur(12)))
    ImageDraw.Draw(tile).rounded_rectangle([30, 30, 30 + w + 2 * border, 30 + h + 2 * border], radius=18, fill=(250, 246, 240, 255))
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=12, fill=255)
    card.putalpha(mask)
    tile.alpha_composite(card, (30 + border, 30 + border))
    if angle:
        tile = tile.rotate(angle, expand=True, resample=Image.BICUBIC)
    img.alpha_composite(tile, (int(x - 30 - border), int(y - 30 - border)))
    return h


def count_badge(img, cx, cy, text, r=30):
    d = ImageDraw.Draw(img)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(24, 18, 10, 235), outline=GOLD, width=4)
    d.text((cx, cy + 1), text, font=anton(int(r * 1.05)), fill=WHITE, anchor="mm")


def hero(img, s):
    art = load_card(s["card"]).convert("RGB")
    crop = art.crop((int(art.width * 0.06), int(art.height * 0.09), int(art.width * 0.94), int(art.height * 0.41)))
    tw, th = 700, 780
    sc = max(tw / crop.width, th / crop.height)
    crop = crop.resize((int(crop.width * sc), int(crop.height * sc)), Image.LANCZOS)
    crop = crop.crop((crop.width - tw, 0, crop.width, th)).convert("RGBA")
    fade = Image.new("L", (tw, th), 255)
    fd = ImageDraw.Draw(fade)
    for x in range(160):
        fd.line([(x, 0), (x, th)], fill=int(255 * x / 160))
    for y in range(180):
        row = Image.new("L", (tw, 1), int(255 * y / 180))
        fade.paste(ImageChops_min(fade.crop((0, th - 1 - y, tw, th - y)), row), (0, th - 1 - y))
    crop.putalpha(fade)
    img.alpha_composite(crop, (W - tw, 330))
    paste_card(img, s["card"], 40, 380, 470, angle=-3)


def grid(img, s):
    cards = s["cards"]
    cols = 7 if len(cards) > 15 else 5 if len(cards) > 8 else 4
    rows = (len(cards) + cols - 1) // cols
    gap = 12
    cw = min(int((1040 - gap * (cols - 1)) / cols), int((760 - gap * (rows - 1)) / rows / 1.396))
    ch = int(cw * 1.396)
    total_w = cols * cw + (cols - 1) * gap
    total_h = rows * ch + (rows - 1) * gap
    x0, y0 = (W - total_w) // 2, 340 + (760 - total_h) // 2
    for i, (cid, n) in enumerate(cards):
        r, c = divmod(i, cols)
        x, y = x0 + c * (cw + gap), y0 + r * (ch + gap)
        card = load_card(cid).resize((cw, ch), Image.LANCZOS)
        m = Image.new("L", (cw, ch), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, cw - 1, ch - 1], radius=8, fill=255)
        card.putalpha(m)
        img.alpha_composite(card, (x, y))
        count_badge(img, x + cw - 24, y + ch - 24, f"x{n}", r=max(20, cw // 6))


def fan(img, s):
    ids = s["cards"]
    if len(ids) == 2:
        paste_card(img, ids[0], 90, 390, 420, angle=6)
        paste_card(img, ids[1], 560, 390, 420, angle=-6)
    else:
        paste_card(img, ids[0], 40, 440, 360, angle=7)
        paste_card(img, ids[2], 670, 440, 360, angle=-7)
        paste_card(img, ids[1], 320, 380, 440)


def panel(img, s):
    paste_card(img, s["card"], 28, 392, 500)
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(over).rectangle([556, 392, 1066, 1100], fill=(255, 226, 150, 150), outline=(255, 246, 226, 200), width=3)
    img.alpha_composite(over)
    d = ImageDraw.Draw(img)
    y = 420
    for label, text in s["rows"]:
        d.text((584, y), label, font=anton(46), fill=INK)
        y += 60
        for line in wrap(text, mont(29, "SemiBold"), 450):
            d.text((584, y), line, font=mont(29, "SemiBold"), fill=INK)
            y += 38
        y += 22


def price(img, s):
    """Ranked list: card thumbnail, name, price."""
    rows = s["rows"]
    y = 352
    rh = min(150, int(750 / len(rows)))
    d = ImageDraw.Draw(img)
    for i, row in enumerate(rows):
        over = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(over).rounded_rectangle([30, y, 1050, y + rh - 12], radius=16, fill=(255, 236, 190, 165))
        img.alpha_composite(over)
        tw = int((rh - 24) / 1.396)
        card = load_card(row["card"]).resize((tw, rh - 24), Image.LANCZOS)
        img.alpha_composite(card, (120, y + 6))
        d.text((70, y + (rh - 12) // 2), str(i + 1), font=anton(56), fill=INK, anchor="mm")
        d.text((140 + tw, y + 22), row["name"], font=fit(row["name"], lambda z: mont(z, "ExtraBold"), 560, 34, 22), fill=INK)
        d.text((140 + tw, y + 70), row.get("sub", ""), font=mont(24, "SemiBold"), fill=(80, 60, 30))
        d.text((1026, y + (rh - 12) // 2), row["price"], font=anton(60), fill=INK, anchor="rm")
        y += rh


def cta(img, s):
    paste_card(img, s["card"], 290, 372, 500)


def tag(img, s):
    """One big card with a large price and a few short lines."""
    paste_card(img, s["card"], 48, 362, 500, angle=-2)
    d = ImageDraw.Draw(img)
    x = 600
    y = 430
    if s.get("kicker"):
        d.text((x, y), s["kicker"], font=fit(s["kicker"], lambda z: mont(z, "ExtraBold"), 440, 36, 24), fill=WHITE)
        y += 60
    shadow_text(img, (x, y), s["price"], fit(s["price"], anton, 450, 132, 60))
    y += 170
    over = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(over).rounded_rectangle([x - 18, y - 16, 1056, 1086], radius=18, fill=(255, 236, 190, 170))
    img.alpha_composite(over)
    for line in s.get("lines", []):
        for part in wrap(line, mont(30, "SemiBold"), 420):
            d.text((x, y), part, font=mont(30, "SemiBold"), fill=INK)
            y += 40
        y += 18


def versions(img, s):
    """Two or three prints side by side, each with its price."""
    items = s["cards"]
    n = len(items)
    w = 300 if n == 3 else 400
    gap = (W - n * w) // (n + 1)
    d = ImageDraw.Draw(img)
    for i, (cid, label, cost) in enumerate(items):
        x = gap + i * (w + gap)
        h = paste_card(img, cid, x, 372, w)
        y = 372 + h + 40
        over = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(over).rounded_rectangle([x - 6, y, x + w + 6, y + 150], radius=18, fill=(24, 18, 10, 215), outline=GOLD, width=3)
        img.alpha_composite(over)
        d.text((x + w // 2, y + 40), label, font=fit(label, lambda z: mont(z, "ExtraBold"), w - 20, 30, 18), fill=GOLD, anchor="mm")
        d.text((x + w // 2, y + 102), cost, font=fit(cost, anton, w - 20, 70, 36), fill=WHITE, anchor="mm")


<<<<<<< HEAD
LAYOUTS = {"hero": hero, "grid": grid, "fan": fan, "panel": panel, "price": price, "cta": cta, "tag": tag, "versions": versions}
=======
def scan(img, s):
    """App call to action: the post's card in a scanner frame with the app logo."""
    cw = 470
    ch = int(cw * 1.396)
    x, y = (W - cw) // 2, 385
    paste_card(img, s["card"], x, y, cw)
    ly = y + int(ch * 0.42)
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).rectangle([x - 40, ly - 30, x + cw + 40, ly + 30], fill=(255, 200, 90, 120))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(18)))
    d = ImageDraw.Draw(img)
    d.rectangle([x - 40, ly - 3, x + cw + 40, ly + 3], fill=(255, 214, 120, 255))
    m, arm, t = 36, 90, 12
    for cx, cy, sx, sy in [(x - m, y - m, 1, 1), (x + cw + m, y - m, -1, 1), (x - m, y + ch + m, 1, -1), (x + cw + m, y + ch + m, -1, -1)]:
        d.rectangle([min(cx, cx + sx * arm), min(cy, cy + sy * t), max(cx, cx + sx * arm), max(cy, cy + sy * t)], fill=WHITE)
        d.rectangle([min(cx, cx + sx * t), min(cy, cy + sy * arm), max(cx, cx + sx * t), max(cy, cy + sy * arm)], fill=WHITE)
    logo = APP_LOGO.resize((210, 210), Image.LANCZOS)
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    shadow.paste((60, 25, 0, 150), (x + cw - 70, y + ch - 190), logo)
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)))
    img.alpha_composite(logo, (x + cw - 75, y + ch - 200))


LAYOUTS = {"hero": hero, "grid": grid, "fan": fan, "panel": panel, "price": price, "cta": cta, "tag": tag, "versions": versions, "scan": scan}
>>>>>>> 8d00756b6b1f6a073e76327e68e4ae34cf258445


def render(manifest_path):
    manifest_path = Path(manifest_path).resolve()
    spec = json.loads(manifest_path.read_text())
    out = manifest_path.parent / "media"
    out.mkdir(exist_ok=True)
    total = len(spec["slides"])
    for i, s in enumerate(spec["slides"], 1):
        img = background(spec["background"])
        frame(img, s["headline"])
        LAYOUTS[s["layout"]](img, s)
        last = i == total
        bottom(img, s.get("bottom", []), swipe=not last, badge=last)
        img.convert("RGB").save(out / f"{i:02d}.jpg", quality=90, optimize=True)
    print(f"Rendered {total} slides to {out}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/render_brandkit.py drafts/<folder>/carousel.json")
    render(sys.argv[1])
